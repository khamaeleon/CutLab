import { describe, expect, it } from 'vitest';
import { FORMATS, suggestAlternate } from '../src/index';

describe('formats', () => {
  it('suggests the other format after two in a row', () => {
    expect(suggestAlternate(['movie-message', 'movie-message'])).toBe('story-recap');
  });
  it('returns null for mixed history', () => {
    expect(suggestAlternate(['movie-message', 'story-recap'])).toBeNull();
  });
  it('uses spec accent colors and lengths', () => {
    expect(FORMATS['story-recap'].accent).toBe('#FF3B30');
    expect(FORMATS['movie-message'].accent).toBe('#FFD600');
    expect(FORMATS['story-recap'].targetSec).toEqual([60, 100]);
    expect(FORMATS['movie-message'].targetSec).toEqual([60, 120]);
  });
});
