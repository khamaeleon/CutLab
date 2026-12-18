import { BEAT_LABELS, segmentDuration, type Beat, type Segment, type Utterance } from '@cutlab/core';

/**
 * 바로 만들기(참고 스타일) 길이 보정.
 * AI가 지시(대사 3~10초, 목표 90초)를 어기고 긴 구간을 골라도 코드에서 목표 길이에 맞춘다.
 */
export const QUICK_LIMITS = {
  /** 대사 장면 최대 길이(초) */
  maxDialogue: 10,
  /** 대사가 하나도 없는 '대사 장면'은 앞에서 이만큼만 */
  silentDialogue: 6,
  /** 내레이션(대사 없는 장면) 최대 길이. 음성이 더 길면 음성 생성 뒤 fitToNarration이 늘린다 */
  maxNarrate: 9,
  /** 따로 정하지 않으면 목표 길이의 몇 배까지 허용할지(단계별 만들기 2 레시피) */
  overshoot: 1.1,
  /** 바로 만들기는 1~3분이면 괜찮아서, 이 길이(초)를 넘을 때만 장면을 뺀다 */
  quickMaxSec: 180,
  /** 본편 대사 장면은 이만큼은 남긴다 */
  minBody: 3,
  padBefore: 0.3,
  padAfter: 0.4,
} as const;

const L = QUICK_LIMITS;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** 구간 [a, b] 안에 들어오는 대사(구간 밖은 잘라서) */
function linesIn(a: number, b: number, lines: Utterance[]) {
  return lines
    .filter((u) => u.end > a && u.start < b)
    .map((u) => ({ start: Math.max(a, u.start), end: Math.min(b, u.end) }))
    .sort((x, y) => x.start - y.start);
}

const speech = (a: number, b: number, lines: Utterance[]) => linesIn(a, b, lines).reduce((t, u) => t + (u.end - u.start), 0);

/** 대사 장면 하나를 대사 위주로 다듬는다. 길면 대사가 가장 많이 들어가는 창(최대 maxDialogue)을 고른다. */
function fitDialogue(seg: Extract<Segment, { type: 'dialogue' }>, lines: Utterance[], maxDialogue: number): Segment {
  const [a, b] = seg.src;
  const inside = linesIn(a, b, lines);
  if (!inside.length) return b - a > maxDialogue ? { ...seg, src: [a, r3(a + Math.min(L.silentDialogue, maxDialogue))] } : seg;
  const span = maxDialogue - L.padBefore - L.padAfter;
  let best = { start: inside[0].start, end: inside[0].end, score: -1 };
  for (let i = 0; i < inside.length; i++) {
    let end = inside[i].end;
    let score = 0;
    for (let j = i; j < inside.length && inside[j].end - inside[i].start <= span; j++) {
      end = inside[j].end;
      score += inside[j].end - inside[j].start;
    }
    // 대사 하나가 창보다 길면 그 대사 앞부분만
    end = Math.min(end, inside[i].start + span);
    if (score > best.score) best = { start: inside[i].start, end, score };
  }
  const start = Math.max(a, best.start - L.padBefore);
  const end = Math.min(b, best.end + L.padAfter, start + maxDialogue);
  return { ...seg, src: [r3(start), r3(end)] };
}

function fitOne(seg: Segment, lines: Utterance[], maxDialogue: number): Segment {
  if (seg.type === 'dialogue') return fitDialogue(seg, lines, maxDialogue);
  if (seg.type === 'narrate' && seg.src[1] - seg.src[0] > L.maxNarrate) return { ...seg, src: [seg.src[0], r3(seg.src[0] + L.maxNarrate)] };
  if (seg.type === 'freeze' && seg.dur > L.maxNarrate) return { ...seg, dur: L.maxNarrate };
  return seg;
}

/**
 * 1) 구간마다 길이를 다듬고 2) 그래도 maxTotal(기본 목표×overshoot)을 넘으면 대사가 드문(말 비율이 낮은) 본편 대사 장면부터 뺀다.
 * 맨 앞 훅과 내레이션 장면은 빼지 않고, 순서는 그대로 둔다.
 */
export function fitQuickSegments(segments: Segment[], lines: Utterance[], targetSec: number, limits: { maxDialogue?: number; maxTotal?: number } = {}): Segment[] {
  const maxDialogue = limits.maxDialogue ?? L.maxDialogue;
  let out = segments.map((s) => fitOne(s, lines, maxDialogue));
  const total = () => out.reduce((t, s) => t + segmentDuration(s), 0);
  const limit = limits.maxTotal ?? targetSec * L.overshoot;
  while (total() > limit + 1e-9) {
    const body = out.filter((s, i) => i > 0 && s.type === 'dialogue');
    if (body.length <= L.minBody) break;
    // 기승전결: 그 역할의 마지막 한 장면과 결말(마지막 본편 장면)은 빼지 않는다
    const lastBody = body.at(-1);
    const count = (b?: Beat) => body.filter((s) => s.type === 'dialogue' && s.beat === b).length;
    const removable = body.filter((s) => s !== lastBody && !(s.type === 'dialogue' && s.beat && s.beat !== 'hook' && count(s.beat) <= 1));
    if (!removable.length) break;
    const ratio = (s: Segment) => (s.type === 'dialogue' ? speech(s.src[0], s.src[1], lines) / segmentDuration(s) : 1);
    // 말 비율이 가장 낮은 장면, 같으면 뒤쪽 장면
    const victim = removable.reduce((worst, s) => (ratio(s) <= ratio(worst) ? s : worst));
    out = out.filter((s) => s !== victim);
  }
  return out;
}

const STORY: Beat[] = ['setup', 'rise', 'turn', 'resolve'];

/**
 * 바로 만들기 구성의 기승전결 점검. 문제가 있으면 AI에게 다시 요청할 때 쓸 설명 목록을 돌려준다(없으면 빈 배열).
 * 본편 대사 장면에 기·승·전·결이 다 있는지, 이 순서인지, 마지막 대사 장면이 결인지 본다.
 */
export function beatProblems(segments: Segment[]): string[] {
  const body = segments.filter((s, i) => i > 0 && s.type === 'dialogue') as Array<Segment & { beat?: Beat }>;
  const beats = body.map((s) => s.beat).filter((b): b is Beat => !!b && b !== 'hook');
  const out: string[] = [];
  const missing = STORY.filter((b) => !beats.includes(b));
  if (missing.length) out.push(`본편에 ${missing.map((b) => `${BEAT_LABELS[b]}(${b})`).join('·')} 장면이 없습니다`);
  const order = beats.map((b) => STORY.indexOf(b));
  if (order.some((v, i) => i > 0 && v < order[i - 1])) out.push('기→승→전→결 순서가 뒤섞였습니다');
  if (body.length && body.at(-1)!.beat !== 'resolve') out.push('마지막 대사 장면이 결(resolve)이 아닙니다');
  return out;
}
