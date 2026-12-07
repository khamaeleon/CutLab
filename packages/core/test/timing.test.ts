import { describe, expect, it } from 'vitest';
import { checkGuardrails, fitToNarration, totalDuration, type Timeline } from '../src/index';

const tl = (duration: number, src: [number, number], ms: number): Timeline => ({
  version: 2,
  format: 'movie-message',
  title: ['a', 'b'],
  workTitle: 'W',
  source: { width: 1920, height: 1080, duration, crop: [0, 0, 1920, 1080] },
  segments: [{ id: 'n1', type: 'narrate', src, narration: '문장', audio: { file: 'f', durationMs: ms, textHash: 'h' } }],
  confirmed: false,
  overrides: [],
});

describe('fitToNarration', () => {
  it('extends narrate src end to fit audio plus pad', () => {
    const { timeline, overflow } = fitToNarration(tl(100, [10, 14], 5000));
    expect(timeline.segments[0].src).toEqual([10, 15.25]);
    expect(overflow).toEqual([]);
  });
  it('reports overflow at clip end', () => {
    const { timeline, overflow } = fitToNarration(tl(14, [10, 14], 5000));
    expect(timeline.segments[0].src).toEqual([10, 14]);
    expect(overflow).toEqual(['n1']);
    const issues = checkGuardrails(timeline, { recentFormats: [], overflow });
    expect(issues.find((i) => i.rule === 'narration-overflow')?.severity).toBe('warn');
  });
  it('grows freeze dur', () => {
    const t = tl(100, [0, 1], 0);
    t.segments = [{ id: 'f', type: 'freeze', src: 3, dur: 2, narration: 'x', audio: { file: 'f', durationMs: 3100, textHash: 'h' } }];
    const { timeline } = fitToNarration(t);
    expect(totalDuration(timeline)).toBeCloseTo(3.35);
  });
});
