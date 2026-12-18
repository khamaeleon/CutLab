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

it('엔딩 카드가 있으면 완성 길이에 3초를 더하고, 구간 길이는 그대로 둔다', async () => {
  const { contentDuration, totalDuration, END_CARD_SEC } = await import('../src');
  const t = {
    version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: '', source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
    segments: [{ id: 's1', type: 'dialogue', src: [0, 5] }, { id: 's2', type: 'dialogue', src: [10, 14] }], targetSec: 60, confirmed: false, overrides: [],
  } as never as import('../src').Timeline;
  expect(contentDuration(t)).toBe(9);
  expect(totalDuration(t)).toBe(9);
  const branded = { ...t, branding: { name: '콕! View', intro: true, endCard: true } };
  expect(totalDuration(branded)).toBe(9 + END_CARD_SEC);
  expect(totalDuration({ ...branded, branding: { ...branded.branding, endCard: false } })).toBe(9);
});

it('엔딩 카드 내레이션이 길면 엔딩 카드를 늘린다', async () => {
  const { endCardSec } = await import('../src');
  const t = { segments: [], branding: { name: 'x', intro: false, endCard: true } } as never as import('../src').Timeline;
  expect(endCardSec(t)).toBe(3);
  expect(endCardSec({ ...t, branding: { ...t.branding!, voice: { file: 'a.mp3', durationMs: 3000, textHash: 'h' } } })).toBeCloseTo(0.3 + 3 + 0.6, 5);
  expect(endCardSec({ ...t, branding: { ...t.branding!, endCard: false } })).toBe(0);
});
