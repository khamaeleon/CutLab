import { describe, expect, it } from 'vitest';
import type { Timeline } from '@cutlab/core';
import { fxStyle, sfxCues, cardProgress } from '../src/fx';
import { fitLines, textWidth } from '../src/fit';

describe('fxStyle', () => {
  it('punch zooms in briefly around its time', () => {
    expect(fxStyle([{ type: 'punch', at: 1 }], 0.5).scale).toBe(1);
    expect(fxStyle([{ type: 'punch', at: 1 }], 1.1).scale).toBeGreaterThan(1.05);
    expect(fxStyle([{ type: 'punch', at: 1 }], 2).scale).toBe(1);
  });
  it('shake moves the picture and stops', () => {
    const mid = fxStyle([{ type: 'shake', at: 1 }], 1.1);
    expect(Math.abs(mid.x) + Math.abs(mid.y)).toBeGreaterThan(0);
    expect(fxStyle([{ type: 'shake', at: 1 }], 2)).toMatchObject({ x: 0, y: 0 });
  });
  it('flash fades a white layer out', () => {
    expect(fxStyle([{ type: 'flash', at: 1 }], 1).flash).toBeGreaterThan(0.5);
    expect(fxStyle([{ type: 'flash', at: 1 }], 1.5).flash).toBe(0);
    expect(fxStyle(undefined, 1)).toEqual({ scale: 1, x: 0, y: 0, flash: 0 });
  });
});

describe('sfxCues', () => {
  it('turns segment-relative sounds into video times', () => {
    const t = {
      segments: [
        { id: 'a', type: 'narrate', src: [0, 4], narration: 'x', sfx: [{ name: 'pop', at: 1 }] },
        { id: 'b', type: 'freeze', src: 5, dur: 2, sfx: [{ name: 'boom', at: 0.5 }] },
      ],
    } as unknown as Timeline;
    expect(sfxCues(t)).toEqual([{ name: 'pop', at: 1 }, { name: 'boom', at: 4.5 }]);
  });
});

describe('cardProgress', () => {
  it('slides in, holds, slides out', () => {
    const card = { text: 'q', at: 10, dur: 3 };
    expect(cardProgress(card, 9)).toBe(0);
    expect(cardProgress(card, 11.5)).toBe(1);
    expect(cardProgress(card, 13.5)).toBe(0);
  });
});

describe('fit for other languages', () => {
  it('counts Japanese kana as full width', () => {
    expect(textWidth('あいう', 10)).toBe(30);
    expect(fitLines('こんにちは世界', { maxWidth: 70, base: 10, min: 10, maxLines: 1 }).overflow).toBe(false);
  });
});
