import type { Segment, Utterance } from './timeline';
import { dropHallucinations } from './hallucination';

/** 말 끊김 방지 기준값 */
export const SNAP = {
  /** 대사 시작 전·끝 뒤 여유(초) */
  padBefore: 0.2,
  padAfter: 0.3,
  /** 이 정도(초) 넘게 대사에 걸쳐 있어야 걸친 것으로 본다(인식 시각의 작은 오차는 무시) */
  overlap: 0.1,
  /** 한쪽으로 최대 이만큼(초)까지만 늘린다 */
  maxExtend: 6,
  /** 끝나지 않은 문장(마침표·물음표 없이 끝남)이 이 간격(초) 안에 다음 말로 이어지면 같은 문장으로 본다 */
  joinGap: 0.3,
};

/** 마침표·물음표·느낌표·말줄임표로 끝나면 문장이 끝난 것으로 본다 */
const endsSentence = (text: string) => /[.?!…。]["'」』)]*\s*$/.test(text);

/**
 * 대사 장면의 시작·끝이 말하는 도중이면, 그 말이 다 들어가도록 구간을 늘린다(시간을 줄이려고 말을 자르지 않는다).
 * 잘린 그 말까지만 늘리고(뒤이어지는 다른 말은 끌고 오지 않음. 단 끝이 안 난 문장이 쉼 없이 이어지면 그 문장 끝까지), 한쪽으로 maxExtend초까지만, 다른 구간과 겹치지 않게 한다.
 */
export function snapToSpeech(segments: Segment[], rawUtterances: Utterance[], duration: number): Segment[] {
  const lines = dropHallucinations(rawUtterances);
  const ranges = segments.map((s) => (s.type === 'freeze' ? [s.src, s.src] : s.src) as [number, number]);
  return segments.map((s, i) => {
    if (s.type !== 'dialogue') return s;
    const [a0, b0] = s.src;
    // 다른 구간과 겹치지 않는 한계
    let lo = Math.max(0, a0 - SNAP.maxExtend);
    let hi = Math.min(duration, b0 + SNAP.maxExtend);
    ranges.forEach(([x, y], j) => {
      if (j === i) return;
      if (y <= a0 + 1e-6) lo = Math.max(lo, y);
      if (x >= b0 - 1e-6) hi = Math.min(hi, x);
    });
    // 잘린 그 말만 다 들어가게 한다(이어지는 다른 말까지 끌고 가지 않는다). 여유는 옆 말 안까지 넣지 않는다.
    let a = a0;
    let b = b0;
    for (const u of lines) {
      if (u.start < a0 - SNAP.overlap && u.end > a0 + SNAP.overlap) {
        const prevEnd = Math.max(-Infinity, ...lines.filter((x) => x.end <= u.start + 1e-6).map((x) => x.end));
        a = Math.min(a, Math.max(lo, u.start - SNAP.padBefore, prevEnd));
      }
      if (u.start < b0 - SNAP.overlap && u.end > b0 + SNAP.overlap) {
        // 문장이 안 끝난 채 바로 다음 말로 이어지면(「반성은 머리로 하는」→「몸으로 하는 거야」) 그 문장 끝까지 함께 넣는다
        let last = u;
        for (;;) {
          const next = lines.find((x) => x !== last && x.start >= last.end - 1e-6 && x.start - last.end <= SNAP.joinGap);
          if (endsSentence(last.text) || !next || next.end > hi) break;
          last = next;
        }
        const nextStart = Math.min(Infinity, ...lines.filter((x) => x.start >= last.end - 1e-6).map((x) => x.start));
        b = Math.max(b, Math.min(hi, last.end + SNAP.padAfter, nextStart));
      }
    }
    if (a === a0 && b === b0) return s;
    const src: [number, number] = [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000];
    ranges[i] = src; // 뒤 구간이 늘어날 때 이 구간과 겹치지 않게
    return { ...s, src } as Segment;
  });
}

/** 컷 경계 기준값 */
export const SHOT = {
  /** 장면 끝(시작)이 원본 화면 전환을 이만큼(초) 이하로 넘으면 다음(앞) 화면이 잠깐 비친다 → 전환 시각으로 맞춘다 */
  maxSliver: 0.5,
  /** 그렇게 맞추면서 잘려도 되는 말의 길이(초). 끝은 말꼬리라 조금 더, 시작은 첫 음절이 잘리지 않게 짧게 */
  speechLossEnd: 0.3,
  speechLossStart: 0.1,
  /** 맞춘 뒤에도 장면이 이 길이(초)보다 짧아지지는 않게 */
  minLen: 1.5,
};

/**
 * 장면 끝(시작)이 원본의 화면 전환 직후(직전)에 걸려 다른 화면이 0.5초도 안 되게 번쩍 비치면, 경계를 화면 전환 시각으로 맞춘다.
 * 원본에서 바로 이어지는 앞뒤 장면과 맞닿은 경계는 그대로 둔다(같은 화면이 이어짐). 대사가 잘리면 그대로 둔다.
 */
export function snapToShots(segments: Segment[], cuts: number[], rawUtterances: Utterance[]): Segment[] {
  if (!cuts.length) return segments;
  const lines = dropHallucinations(rawUtterances);
  const speechIn = (x: number, y: number) => lines.reduce((s, u) => s + Math.max(0, Math.min(y, u.end) - Math.max(x, u.start)), 0);
  const eps = 1e-6;
  return segments.map((s, i) => {
    if (s.type === 'freeze') return s;
    const [a0, b0] = s.src;
    const prev = segments[i - 1];
    const next = segments[i + 1];
    const joinedBefore = prev && prev.type !== 'freeze' && Math.abs(prev.src[1] - a0) < 0.05;
    const joinedAfter = next && next.type !== 'freeze' && Math.abs(next.src[0] - b0) < 0.05;
    const talk = s.type === 'dialogue';
    let a = a0;
    let b = b0;
    if (!joinedBefore) {
      const c = Math.max(-Infinity, ...cuts.filter((x) => x > a0 + eps && x <= a0 + SHOT.maxSliver));
      if (Number.isFinite(c) && (!talk || speechIn(a0, c) <= SHOT.speechLossStart)) a = c;
    }
    if (!joinedAfter) {
      const c = Math.min(Infinity, ...cuts.filter((x) => x < b0 - eps && x >= b0 - SHOT.maxSliver));
      if (Number.isFinite(c) && (!talk || speechIn(c, b0) <= SHOT.speechLossEnd)) b = c;
    }
    if ((a === a0 && b === b0) || b - a < SHOT.minLen) return s;
    return { ...s, src: [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000] } as Segment;
  });
}
