import type { Segment, Timeline } from './timeline';

export function segmentDuration(seg: Segment): number {
  return seg.type === 'freeze' ? seg.dur : (seg.src[1] - seg.src[0]) / (seg.effect?.speed ?? 1);
}

/** 채널 엔딩 카드 길이(초). 구간들이 끝난 뒤에 붙는다 */
export const END_CARD_SEC = 3;

/** 구간들(원본 영상)만의 길이. 엔딩 카드는 빼고 */
export function contentDuration(t: Timeline): number {
  return t.segments.reduce((s, seg) => s + segmentDuration(seg), 0);
}

/** 엔딩 카드에서 읽는 내레이션 */
export const END_CARD_NARRATION = '재밌게 보셨다면, 좋아요와 구독 부탁드려요!';
/** 엔딩 카드 내레이션이 시작되는 때(엔딩 카드 시작부터 초) */
export const END_CARD_VOICE_AT = 0.3;
/** 채널 엔딩 음악이 엔딩 카드보다 먼저 시작하는 시간(초) — 마지막 장면부터 깔린다 */
export const OUTRO_LEAD_SEC = 4;

/** 엔딩 카드 길이: 기본 3초, 내레이션이 길면 끝까지 들리게 늘린다 */
export function endCardSec(t: Timeline): number {
  const b = t.branding;
  if (!b?.endCard) return 0;
  return Math.max(END_CARD_SEC, b.voice ? END_CARD_VOICE_AT + b.voice.durationMs / 1000 + 0.6 : 0);
}

/** 완성 영상 길이 = 구간들 + 엔딩 카드 */
export function totalDuration(t: Timeline): number {
  return contentDuration(t) + endCardSec(t);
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
