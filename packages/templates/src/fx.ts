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
