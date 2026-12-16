import { describe, expect, it } from 'vitest';
import { sanitize, type RawSegment } from '../src/ai/sanitize';

const ctx = { duration: 30, cropW: 1920, cropH: 770 };
const seg = (p: Partial<RawSegment>): RawSegment => ({
  type: 'narrate', start: 0, end: 5, narration: '문장', caption: null, zoomTo: null, ...p,
});

describe('sanitize', () => {
  it('clamps src to the clip duration', () => {
    const out = sanitize([seg({ start: 25, end: 99 })], ctx);
    expect(out[0].src).toEqual([25, 30]);
  });
  it('sorts by start and removes overlaps', () => {
    const out = sanitize([seg({ start: 10, end: 15 }), seg({ start: 0, end: 12, type: 'dialogue', narration: null })], ctx);
    expect(out.map((s) => s.src)).toEqual([[0, 12], [12, 15]]);
    expect(out.map((s) => s.id)).toEqual(['s1', 's2']);
  });
  it('drops segments shorter than 0.5s', () => {
    expect(sanitize([seg({ start: 3, end: 3.2 })], ctx)).toEqual([]);
  });
  it('turns narrate without narration into dialogue and strips narration from dialogue', () => {
    const out = sanitize([seg({ narration: '  ' }), seg({ start: 5, end: 8, type: 'dialogue', narration: '없애기' })], ctx);
    expect(out.map((s) => s.type)).toEqual(['dialogue', 'dialogue']);
    expect('narration' in out[1]).toBe(false);
  });
  it('clamps zoom rectangles into the cropped frame and freeze duration to 0.5..6s', () => {
    const out = sanitize([seg({ type: 'freeze', start: 4, end: 20, zoomTo: [1800, 700, 500, 300] })], ctx);
    const f = out[0] as any;
    expect(f.dur).toBe(6);
    expect(f.effect.zoomTo).toEqual([1420, 470, 500, 300]);
  });
  it('keepOrder면 배열 순서를 지키고 겹치는 구간만 버린다', () => {
    const out = sanitize([
      seg({ start: 20, end: 25, type: 'dialogue', narration: null }),
      seg({ start: 2, end: 8 }),
      seg({ start: 22, end: 24, type: 'dialogue', narration: null }),
      seg({ start: 10, end: 14, type: 'dialogue', narration: null }),
    ], { ...ctx, keepOrder: true });
    expect(out.map((s) => s.src)).toEqual([[20, 25], [2, 8], [10, 14]]);
    expect(out.map((s) => s.type)).toEqual(['dialogue', 'narrate', 'dialogue']);
  });
});
