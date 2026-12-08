import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, EMOTIONS, PERSPECTIVES, VOICES, estimateCost, shareRange } from '../src/index';

describe('style', () => {
  it('uses the format default share for auto', () => {
    expect(shareRange({ ...DEFAULT_STYLE, narrationShare: 'auto' }, 'story-recap')).toEqual([0.6, 0.65]);
  });
  it('turns a fixed share into a narrow range', () => {
    expect(shareRange({ ...DEFAULT_STYLE, narrationShare: 0.8 }, 'movie-message')).toEqual([0.78, 0.82]);
  });
  it('lists 13 OpenAI voices and all perspectives and emotions', () => {
    expect(VOICES).toHaveLength(13);
    expect(Object.keys(PERSPECTIVES)).toEqual(['auto', 'empathy', 'critique', 'psychology', 'foreshadow', 'viewpoint', 'playbyplay']);
    expect(Object.keys(EMOTIONS)).toEqual(['auto', 'calm', 'warm', 'cheerful', 'tense', 'serious']);
  });
});

describe('estimateCost', () => {
  it('gives a plausible won amount for a one-minute short', () => {
    const c = estimateCost({ usedSec: 120, targetSec: 60, share: 0.65, model: 'gpt-5.4-mini' });
    expect(c.krw).toBeGreaterThan(80);
    expect(c.krw).toBeLessThan(400);
  });
  it('grows with the amount of footage used', () => {
    const a = estimateCost({ usedSec: 60, targetSec: 60, share: 0.65, model: 'gpt-5.4-mini' });
    const b = estimateCost({ usedSec: 600, targetSec: 60, share: 0.65, model: 'gpt-5.4-mini' });
    expect(b.krw).toBeGreaterThan(a.krw);
  });
  it('costs more with the larger model', () => {
    const a = estimateCost({ usedSec: 120, targetSec: 60, share: 0.65, model: 'gpt-5.4-mini' });
    const b = estimateCost({ usedSec: 120, targetSec: 60, share: 0.65, model: 'gpt-5.4' });
    expect(b.krw).toBeGreaterThan(a.krw);
  });
});
