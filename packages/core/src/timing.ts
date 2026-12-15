import type { Segment, Timeline } from './timeline';

export function segmentDuration(seg: Segment): number {
  return seg.type === 'freeze' ? seg.dur : seg.src[1] - seg.src[0];
}

export function totalDuration(t: Timeline): number {
  return t.segments.reduce((s, seg) => s + segmentDuration(seg), 0);
}

/** 실제로 들리는 내레이션 시간(구간 길이를 넘는 부분은 제외). */
export function narrationSeconds(t: Timeline): number {
  if (t.narrationMode === 'caption') return 0;
  return t.segments.reduce((s, seg) => {
    if (seg.type === 'dialogue' || seg.narrationMuted || !seg.audio) return s;
    return s + Math.min(seg.audio.durationMs / 1000, segmentDuration(seg));
  }, 0);
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * 내레이션 음성 길이에 맞춰 구간을 늘린다.
 * narrate: 같은 장면을 이어서 보여주도록 src 끝을 연장(클립 끝까지). 모자라면 overflow.
 * freeze: dur을 늘린다.
 */
export function fitToNarration(t: Timeline, padSec = 0.25): { timeline: Timeline; overflow: string[] } {
  const overflow: string[] = [];
  if (t.narrationMode === 'caption') return { timeline: t, overflow };
  const segments = t.segments.map((seg): Segment => {
    if (seg.type === 'dialogue' || seg.narrationMuted || !seg.audio) return seg;
    const need = seg.audio.durationMs / 1000 + padSec;
    if (seg.type === 'freeze') return { ...seg, dur: round(Math.max(seg.dur, need)) };
    const [a, b] = seg.src;
    if (b - a >= need) return seg;
    const end = round(Math.min(t.source.duration, a + need));
    if (end - a < need - 1e-6) overflow.push(seg.id);
    return { ...seg, src: [a, end] };
  });
  return { timeline: { ...t, segments }, overflow };
}
