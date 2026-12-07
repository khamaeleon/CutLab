import { describe, expect, it } from 'vitest';
import { parseTimeline } from '../src/index';

const example = {
  version: 2,
  format: 'story-recap',
  title: ['몇 번을 살려줬는데', '결국 [배신]한 동생'],
  workTitle: '작품명',
  source: { width: 1920, height: 770, duration: 184.2, crop: [0, 154, 1920, 770] },
  segments: [
    { id: 's1', type: 'narrate', src: [12.0, 19.5], narration: '쳐다보던 백기태는', caption: 'auto' },
    { id: 's2', type: 'dialogue', src: [19.5, 22.8], caption: '50, 71, 16' },
    { id: 's3', type: 'narrate', src: [22.8, 28.0], narration: '비밀번호까지 알려주는데' },
    { id: 's4', type: 'freeze', src: 28.0, dur: 2.0, effect: { zoomTo: [600, 100, 700, 520] }, narration: '...' },
  ],
  confirmed: false,
  overrides: [],
};

const withSeg = (seg: object) => ({ ...example, segments: [seg] });

describe('parseTimeline', () => {
  it('accepts the spec example', () => {
    const t = parseTimeline(example);
    expect(t.segments).toHaveLength(4);
    expect(t.segments[3].type).toBe('freeze');
  });
  it('rejects unknown segment type', () => {
    expect(() => parseTimeline(withSeg({ id: 'x', type: 'pause', src: [0, 1] }))).toThrow();
  });
  it('rejects narrate with reversed src', () => {
    expect(() => parseTimeline(withSeg({ id: 'x', type: 'narrate', src: [5, 3], narration: 'a' }))).toThrow();
  });
  it('rejects freeze without dur', () => {
    expect(() => parseTimeline(withSeg({ id: 'x', type: 'freeze', src: 3 }))).toThrow();
  });
  it('rejects narrate without narration', () => {
    expect(() => parseTimeline(withSeg({ id: 'x', type: 'narrate', src: [0, 3] }))).toThrow();
  });
  it('rejects dialogue with narration', () => {
    expect(() => parseTimeline(withSeg({ id: 'x', type: 'dialogue', src: [0, 3], narration: 'no' }))).toThrow();
  });
});
