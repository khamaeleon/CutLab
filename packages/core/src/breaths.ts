import type { Segment, Utterance } from './timeline';

/** 대사 사이 빈 구간이 이보다 길면 잘라 낸다(초). */
export const BREATH_GAP = 0.35;
/** 대사 앞뒤로 남겨 둘 여유(초). */
const PAD = 0.12;
/** 이보다 짧은 조각은 버린다(초). */
const MIN_PIECE = 0.4;
/** 같은 장면에서 이어지는 두 번째 대사부터 살짝 확대하는 배율. */
export const PUNCH_IN = 1.1;

const r3 = (n: number) => Math.round(n * 1000) / 1000;

type Timed<T> = T & { at: number };

/** 구간 기준 시각(at)을 조각 기준으로 옮긴다. 빈 구간에 떨어진 것은 다음 조각 시작으로 보낸다. */
function moveTimed<T>(list: Timed<T>[] | undefined, start: number, pieces: Array<[number, number]>): Array<Timed<T>[] | undefined> {
  const out: Timed<T>[][] = pieces.map(() => []);
  for (const item of list ?? []) {
    const abs = start + item.at;
    let i = pieces.findIndex(([a, b]) => abs >= a && abs < b);
    let at = i >= 0 ? abs - pieces[i][0] : 0;
    if (i < 0) {
      i = pieces.findIndex(([a]) => a > abs);
      if (i < 0) continue;
      at = 0;
    }
    out[i].push({ ...item, at: r3(at) });
  }
  return out.map((x) => (x.length ? x : undefined));
}

/**
 * 원본 대사 구간에서 말이 없는 "호흡"을 잘라 낸다.
 * 대사 인식 결과(STT)를 기준으로 대사 앞뒤의 침묵을 줄이고, 대사 사이가 길게 비면 구간을 나눈다.
 * 나뉜 조각 중 두 번째부터는 같은 장면에서 대사가 이어지는 것이라 살짝 확대(punch)한다.
 * 내레이션 구간, 대사가 없는 구간, 번역 자막(caption)이 붙은 구간은 그대로 둔다.
 */
export function trimBreaths(segments: Segment[], utterances: Utterance[], gap = BREATH_GAP): Segment[] {
  return segments.flatMap((seg): Segment[] => {
    if (seg.type !== 'dialogue' || seg.caption) return [seg];
    const [a, b] = seg.src;
    const spans = utterances
      .filter((u) => u.end > a && u.start < b)
      .map((u) => [Math.max(a, u.start), Math.min(b, u.end)] as [number, number])
      .sort((x, y) => x[0] - y[0]);
    if (!spans.length) return [seg];
    const merged: Array<[number, number]> = [];
    for (const s of spans) {
      const last = merged.at(-1);
      if (last && s[0] - last[1] <= gap) last[1] = Math.max(last[1], s[1]);
      else merged.push([...s]);
    }
    const pieces = merged
      .map(([x, y]) => [r3(Math.max(a, x - PAD)), r3(Math.min(b, y + PAD))] as [number, number])
      .filter(([x, y]) => y - x >= MIN_PIECE);
    if (!pieces.length) return [seg];
    const fx = moveTimed(seg.fx, a, pieces);
    const sfx = moveTimed(seg.sfx, a, pieces);
    return pieces.map(([x, y], i) => {
      const { fx: _f, sfx: _s, effect, ...rest } = seg;
      const punch = i > 0 && !effect?.zoomTo ? { ...effect, punch: PUNCH_IN } : effect;
      return {
        ...rest,
        id: i === 0 ? seg.id : `${seg.id}-${i + 1}`,
        src: [x, y],
        ...(punch && { effect: punch }),
        ...(fx[i] && { fx: fx[i] }),
        ...(sfx[i] && { sfx: sfx[i] }),
      } as Segment;
    });
  });
}

/** 음량 기준(dBFS). 대사·내레이션은 0~-6, 효과음은 -6~-12, 내레이션 밑 원본 소리는 그보다 낮게. */
export const AUDIO_LEVELS = {
  /** 전처리·음성 생성 때 맞추는 라우드니스(LUFS). 대사와 내레이션이 같은 크기로 들리게 한다. */
  targetLufs: -16,
  /** 내레이션 재생 속도 배율(음 높이는 그대로). 1.2 = 20% 빠르게 */
  narrationSpeed: 1.2,
  speechDb: 0,
  sfxDb: -9,
  /** 내레이션이 나올 때 깔리는 원본 소리 */
  bedDb: -16.5,
} as const;

export const dbToGain = (db: number) => (db === 0 ? 1 : Math.round(10 ** (db / 20) * 1000) / 1000);
