import { describe, expect, it } from 'vitest';
import { FORMATS, TARGETS, suggestAlternate } from '../src/index';

describe('formats', () => {
  it('suggests the other format after two in a row', () => {
    expect(suggestAlternate(['movie-message', 'movie-message'])).toBe('story-recap');
  });
  it('returns null for mixed history', () => {
    expect(suggestAlternate(['movie-message', 'story-recap'])).toBeNull();
  });
  it('uses spec accent colors and narration shares', () => {
    expect(FORMATS['story-recap'].accent).toBe('#FF3B30');
    expect(FORMATS['movie-message'].accent).toBe('#FFD600');
    expect(FORMATS['story-recap'].narrationShare).toEqual([0.6, 0.65]);
    expect(FORMATS['movie-message'].narrationShare).toEqual([0.6, 0.7]);
  });
});

describe('targets', () => {
  it('offers 1, 2 and 3 minutes', () => {
    expect(TARGETS.map((t) => [t.sec, t.label])).toEqual([[60, '1분'], [120, '2분'], [180, '3분']]);
  });
});
