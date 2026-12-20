import { segmentDuration, type FxType, type SfxName, type Timeline } from '@cutlab/core';

export type FxState = { scale: number; x: number; y: number; flash: number };
const NONE: FxState = { scale: 1, x: 0, y: 0, flash: 0 };

const PUNCH = 0.45;
const SHAKE = 0.5;
const FLASH = 0.35;

/** 구간 시작 기준 t초에서의 강조 효과 상태. */
export function fxStyle(list: Array<{ type: FxType; at: number }> | undefined, t: number): FxState {
  const s = { ...NONE };
  for (const f of list ?? []) {
    const d = t - f.at;
    if (d < 0) continue;
    if (f.type === 'punch' && d < PUNCH) s.scale *= 1 + 0.12 * Math.sin((Math.PI * d) / PUNCH);
    if (f.type === 'shake' && d < SHAKE) {
      const amp = 22 * (1 - d / SHAKE);
      s.x += amp * Math.sin(d * 90);
      s.y += amp * Math.cos(d * 73);
    }
    if (f.type === 'flash' && d < FLASH) s.flash = Math.max(s.flash, 0.85 * (1 - d / FLASH));
  }
  return s;
}

/** 구간 기준 효과음을 영상 전체 시각으로 바꾼다. */
export function sfxCues(t: Timeline): Array<{ name: SfxName; at: number }> {
  const out: Array<{ name: SfxName; at: number }> = [];
  let cursor = 0;
  for (const seg of t.segments) {
    for (const s of seg.sfx ?? []) out.push({ name: s.name, at: Math.round((cursor + s.at) * 1000) / 1000 });
    cursor += segmentDuration(seg);
  }
  return out;
}

const SLIDE = 0.35;
/** 댓글 카드 등장 정도(0~1): 0.35초 들어오고, 머물고, 0.35초 나간다. */
export function cardProgress(card: { at: number; dur: number }, t: number): number {
  const d = t - card.at;
  if (d <= 0 || d >= card.dur) return 0;
  return Math.min(1, d / SLIDE, (card.dur - d) / SLIDE);
}

const POP_IN = 0.25;
const POP_OUT = 0.2;
/** 스티커 상태: 0.25초에 1.25배까지 튀어나왔다 1배로 앉고, 끝 0.2초에 사라진다. */
export function stickerState(s: { at: number; dur: number }, t: number): { scale: number; opacity: number } | null {
  const d = t - s.at;
  if (d < 0 || d >= s.dur) return null;
  const scale = d < POP_IN ? 1.25 * Math.sin((Math.PI / 2) * (d / POP_IN)) : 1 + 0.25 * Math.max(0, 1 - (d - POP_IN) / 0.15);
  const opacity = Math.min(1, (s.dur - d) / POP_OUT);
  return { scale: Math.max(0.01, scale), opacity };
}

const NOTE_IN = 0.4;
/** 글귀 카드: 0.4초에 걸쳐 아래에서 떠오르며 나타나고, 끝 0.3초에 사라진다. */
export function noteState(s: { at: number; dur: number }, t: number): { y: number; opacity: number } | null {
  const d = t - s.at;
  if (d < 0 || d >= s.dur) return null;
  const p = Math.min(1, d / NOTE_IN);
  const ease = 1 - (1 - p) ** 3;
  return { y: (1 - ease) * 30, opacity: Math.min(ease, (s.dur - d) / 0.3) };
}

/** 순위표가 확대되며 사라지는 시간(초) */
export const BOARD_EXIT = 0.4;
type Show = { at: number; dur: number; filled: number; settled?: boolean; focus?: number; exit?: 'zoom' };
/**
 * 순위표 상태: 보여 줄 때(0.25초 페이드, 앞뒤로 이어지는 표가 있으면 페이드 없이 그대로)와
 * 새 항목이 들어오는 정도(0.45초, 0.3초 뒤 시작), 끝의 확대 퇴장 정도(exit). 안 보이면 null
 */
export function boardState(shows: Show[], t: number): { opacity: number; filled: number; enter: number; slot: number; settled: boolean; focus?: number; exit: number } | null {
  const s = shows.find((x) => t >= x.at && t < x.at + x.dur);
  if (!s) return null;
  const d = t - s.at;
  const joined = (a: number) => shows.some((x) => x !== s && Math.abs(x.at + (a > 0 ? 0 : x.dur) - (a > 0 ? s.at + s.dur : s.at)) < 0.02);
  const fadeIn = joined(-1) ? 1 : d / 0.25;
  const fadeOut = joined(1) || s.exit ? 1 : (s.dur - d) / 0.25;
  const p = Math.min(1, Math.max(0, (d - 0.3) / 0.45));
  // 순위 소개: 칸이 0.3초에 생기고, 0.35초부터 0.45초 동안 대사가 밀려 들어온다
  const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
  const e = s.exit ? Math.min(1, Math.max(0, (d - (s.dur - BOARD_EXIT)) / BOARD_EXIT)) : 0;
  return {
    opacity: Math.min(1, fadeIn, fadeOut) * (1 - e),
    filled: s.filled,
    enter: s.focus !== undefined ? ease((d - 0.35) / 0.45) : s.filled > 0 && !s.settled ? 1 - (1 - p) ** 3 : 1,
    slot: s.focus !== undefined ? ease(d / 0.3) : 1,
    settled: !!s.settled,
    ...(s.focus !== undefined && { focus: s.focus }),
    exit: e * e,
  };
}

/** 포스터 소개 상태: 포스터 카드가 0.5초에 떠오르고(그동안 아주 천천히 커짐), 글자는 0.35초 뒤 따라 들어오고, 끝 0.35초에 사라진다. */
export function posterState(s: { at: number; dur: number }, t: number): { opacity: number; enter: number; text: number; zoom: number } | null {
  const d = t - s.at;
  if (d < 0 || d >= s.dur) return null;
  const ease = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
  return { opacity: Math.min(1, (s.dur - d) / 0.35), enter: ease(d / 0.5), text: ease((d - 0.35) / 0.5), zoom: 1 + 0.04 * (d / s.dur) };
}
