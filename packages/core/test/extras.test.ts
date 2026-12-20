import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, LANGS, SFX_NAMES, checkGuardrails, clampExtras, parseTimeline, stripEmphasis, type Timeline,
} from '../src/index';

const base = (over: Partial<Timeline> = {}): Timeline => ({
  version: 2,
  format: 'story-recap',
  title: ['a', 'b'],
  workTitle: 'W',
  source: { width: 1920, height: 1080, duration: 100, crop: [0, 0, 1920, 1080] },
  segments: [
    {
      id: 's1', type: 'narrate', src: [0, 40], narration: '내레이션', audio: { file: 'a', durationMs: 39000, textHash: 'h' },
      fx: [{ type: 'punch', at: 2 }], sfx: [{ name: 'whoosh', at: 1 }, { name: 'pop', at: 3 }, { name: 'ding', at: 5 }, { name: 'boom', at: 7 }, { name: 'tick', at: 9 }],
    },
  ],
  confirmed: false,
  overrides: [],
  ...over,
});

describe('extras schema', () => {
  it('accepts comment card, thumbnail, language and segment fx/sfx', () => {
    const t = parseTimeline({
      ...base(),
      commentCard: { text: '여러분이라면?', at: 10, dur: 3 },
      thumbnail: { frameTime: 12.5, text: ['첫 줄', '둘째 [줄]'] },
      language: 'ja',
    });
    expect(t.commentCard?.text).toBe('여러분이라면?');
    expect(t.language).toBe('ja');
  });
  it('rejects unknown effects and sounds', () => {
    expect(() => parseTimeline({ ...base(), segments: [{ ...base().segments[0], fx: [{ type: 'spin', at: 1 }] }] })).toThrow();
    expect(() => parseTimeline({ ...base(), segments: [{ ...base().segments[0], sfx: [{ name: 'laser', at: 1 }] }] })).toThrow();
  });
  it('lists sounds, languages and default settings', () => {
    expect(SFX_NAMES).toEqual(['whoosh', 'swish', 'pop', 'ding', 'click', 'tick', 'boom', 'rise', 'reveal']);
    expect(LANGS.map((l) => l.id)).toEqual(['ko', 'en', 'ja', 'es', 'zh']);
    expect(DEFAULT_SETTINGS.uploadSlots).toEqual(['08:00', '19:00']);
    expect(DEFAULT_SETTINGS.extras).toEqual({ commentCard: true, sfx: true, fx: true });
  });
});

describe('stripEmphasis', () => {
  it('removes highlight brackets for TTS', () => {
    expect(stripEmphasis('결국 [배신]한 동생')).toBe('결국 배신한 동생');
  });
});

describe('clampExtras', () => {
  it('keeps fx and sfx inside the segment and the card inside the video', () => {
    const t = base({ commentCard: { text: 'x', at: 99, dur: 3 } });
    t.segments[0] = { ...t.segments[0], fx: [{ type: 'flash', at: 55 }], sfx: [{ name: 'pop', at: -2 }] } as any;
    const c = clampExtras(t);
    expect((c.segments[0] as any).fx[0].at).toBe(39.9);
    expect((c.segments[0] as any).sfx[0].at).toBe(0);
    expect(c.commentCard!.at).toBe(37);
  });
});

describe('sfx density', () => {
  it('warns about more than one sound per 10 seconds', () => {
    const issues = checkGuardrails(base(), { recentFormats: [] });
    expect(issues.find((i) => i.rule === 'sfx-density')?.severity).toBe('warn');
  });
});

it('바로 만들기 제목 2줄째는 [ ]가 없어도 강조 제목으로 그린다', async () => {
  const { displayTitle } = await import('../src');
  expect(displayTitle({ title: ['어른이 애들 무서워하면', '세상 망하거든'], editingPreset: 'reference-story' })).toEqual(['어른이 애들 무서워하면', '[세상 망하거든]']);
  expect(displayTitle({ title: ['a', '[이미] 강조'], editingPreset: 'reference-story' })).toEqual(['a', '[이미] 강조']);
  expect(displayTitle({ title: ['a', '그대로'] })).toEqual(['a', '그대로']);
});
