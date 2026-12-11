import { describe, expect, it } from 'vitest';
import { LAYOUT_LIMITS, TimelineSchema, layoutY } from '../src';

describe('text layout', () => {
  it('uses each format default when nothing was moved', () => {
    expect(layoutY('story-recap')).toEqual({ titleY: 110, subtitleY: 1400, bottomY: 1680 });
    expect(layoutY('movie-message')).toEqual({ titleY: 200, subtitleY: 1420, bottomY: null });
  });
  it('applies offsets and keeps text on screen', () => {
    expect(layoutY('story-recap', { titleDy: 300, subtitleDy: -200, bottomDy: 40 })).toEqual({ titleY: 410, subtitleY: 1200, bottomY: 1720 });
    const far = layoutY('story-recap', { titleDy: -999, subtitleDy: 999, bottomDy: 999 });
    expect(far.titleY).toBe(LAYOUT_LIMITS.title[0]);
    expect(far.subtitleY).toBe(LAYOUT_LIMITS.subtitle[1]);
    expect(far.bottomY).toBe(LAYOUT_LIMITS.bottom[1]);
  });
  it('is part of the saved script', () => {
    const base = { version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: 'w', source: { width: 1, height: 1, duration: 1, crop: [0, 0, 1, 1] }, segments: [], confirmed: false, overrides: [] };
    expect(TimelineSchema.parse({ ...base, layout: { titleDy: 40 } }).layout).toEqual({ titleDy: 40 });
    expect(() => TimelineSchema.parse({ ...base, layout: { titleDy: 5000 } })).toThrow();
  });
});
