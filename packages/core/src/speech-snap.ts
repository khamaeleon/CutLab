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
};

/**
 * 대사 장면의 시작·끝이 말하는 도중이면, 그 말이 다 들어가도록 구간을 늘린다(시간을 줄이려고 말을 자르지 않는다).
 * 잘린 그 말까지만 늘리고(뒤이어지는 다른 말은 끌고 오지 않음), 한쪽으로 maxExtend초까지만, 다른 구간과 겹치지 않게 한다.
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
        const nextStart = Math.min(Infinity, ...lines.filter((x) => x.start >= u.end - 1e-6).map((x) => x.start));
        b = Math.max(b, Math.min(hi, u.end + SNAP.padAfter, nextStart));
      }
    }
    if (a === a0 && b === b0) return s;
    const src: [number, number] = [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000];
    ranges[i] = src; // 뒤 구간이 늘어날 때 이 구간과 겹치지 않게
    return { ...s, src } as Segment;
  });
}
