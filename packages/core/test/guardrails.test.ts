import { describe, expect, it } from 'vitest';
import { canRender, checkGuardrails, markEdited, type Segment, type Timeline } from '../src/index';

const base = (segments: Segment[], extra: Partial<Timeline> = {}): Timeline => ({
  version: 2,
  format: 'story-recap',
  title: ['제목 하나', '제목 [둘]'],
  workTitle: 'W',
  source: { width: 1920, height: 770, duration: 600, crop: [0, 0, 1920, 770] },
  segments,
  confirmed: false,
  overrides: [],
  ...extra,
});
const narr = (id: string, a: number, b: number, sec: number): Segment => ({
  id, type: 'narrate', src: [a, b], narration: '내레이션', audio: { file: 'x', durationMs: sec * 1000, textHash: 'h' },
});
const dlg = (id: string, a: number, b: number): Segment => ({ id, type: 'dialogue', src: [a, b] });
const rules = (t: Timeline, recent: any[] = []) => checkGuardrails(t, { recentFormats: recent }).map((i) => `${i.rule}:${i.severity}`);

describe('narration coverage', () => {
  it('warns below 60% without blocking rendering', () => {
    // total 80s, narration 47s · 60% 미만은 경고만 한다(원본 대사 중심 숏츠도 만들 수 있게)
    const t = base([narr('a', 0, 47, 47), dlg('b', 47, 51), narr('c', 51, 80, 0)]);
    const issue = checkGuardrails(t, { recentFormats: [] }).find((i) => i.rule === 'narration-coverage');
    expect(issue?.severity).toBe('warn');
    expect(issue?.message).toContain('60%');
  });
  it('passes at 60%', () => {
    const t = base([narr('a', 0, 48, 48), dlg('b', 48, 52), narr('c', 52, 80, 0)]);
    expect(rules(t).some((r) => r.startsWith('narration-coverage'))).toBe(false);
  });
  it('does not check coverage for caption-only narration', () => {
    const t = base([narr('a', 0, 47, 47), dlg('b', 47, 51), narr('c', 51, 80, 0)], { narrationMode: 'caption' });
    expect(rules(t).some((r) => r.startsWith('narration-coverage'))).toBe(false);
  });
});

describe('raw audio run', () => {
  it('blocks adjacent dialogue summing over 5s', () => {
    const t = base([narr('a', 0, 50, 50), dlg('b', 50, 53), dlg('c', 53, 55.5), narr('d', 55.5, 70, 14.5)]);
    const issue = checkGuardrails(t, { recentFormats: [] }).find((i) => i.rule === 'raw-audio-run');
    expect(issue?.severity).toBe('block');
    expect(issue?.segmentIds).toEqual(['b', 'c']);
  });
  it('allows a single 5s dialogue', () => {
    const t = base([narr('a', 0, 50, 50), dlg('b', 50, 55), narr('d', 55, 70, 15)]);
    expect(rules(t)).not.toContain('raw-audio-run:block');
  });
});

describe('length', () => {
  it('warns under 30s', () => expect(rules(base([narr('a', 0, 25, 25)]))).toContain('length:warn'));
  it('warns over 120s', () => expect(rules(base([narr('a', 0, 130, 130)]))).toContain('length:warn'));
  it('blocks over 180s', () => expect(rules(base([narr('a', 0, 181, 181)]))).toContain('length:block'));
});

describe('format repeat and banned words', () => {
  it('warns third consecutive same format', () => {
    expect(rules(base([narr('a', 0, 60, 60)]), ['story-recap', 'story-recap'])).toContain('format-repeat:warn');
  });
  it('warns masked profanity in title', () => {
    expect(rules(base([narr('a', 0, 60, 60)], { title: ['대머리 쥐X끼', '둘'] }))).toContain('banned-words:warn');
  });
});

describe('render gate', () => {
  // 원본 대사가 6초 이어져 raw-audio-run 차단이 생기는 타임라인
  const t = base([narr('a', 0, 47, 47), dlg('b', 47, 53), narr('c', 53, 80, 27)]);
  const issues = checkGuardrails(t, { recentFormats: [] });
  it('blocks unconfirmed', () => expect(canRender(t, issues)).toBe(false));
  it('blocks confirmed with unoverridden block', () => expect(canRender({ ...t, confirmed: true }, issues)).toBe(false));
  it('allows confirmed with overrides', () =>
    expect(canRender({ ...t, confirmed: true, overrides: ['raw-audio-run'] }, issues)).toBe(true));
  it('does not block on low narration coverage alone', () => {
    const low = base([narr('a', 0, 47, 47), dlg('b', 47, 51), narr('c', 51, 80, 29)]);
    expect(canRender({ ...low, confirmed: true }, checkGuardrails(low, { recentFormats: [] }))).toBe(true);
  });
  it('markEdited resets confirmation', () => expect(markEdited({ ...t, confirmed: true }).confirmed).toBe(false));
});

describe('review fixes', () => {
  it('blocks rendering when a narration line has no audio, even if overridden', () => {
    const t = base([narr('a', 0, 40, 40), { id: 'b', type: 'narrate', src: [40, 60], narration: '음성 없음' }], {
      confirmed: true,
      overrides: ['missing-audio' as any, 'narration-coverage'],
    });
    const issues = checkGuardrails(t, { recentFormats: [] });
    const miss = issues.find((i) => i.rule === 'missing-audio');
    expect(miss?.severity).toBe('block');
    expect(miss?.segmentIds).toEqual(['b']);
    expect(canRender(t, issues)).toBe(false);
  });

  it('warns about foreign dialogue without a Korean caption', () => {
    const t = base([narr('a', 0, 50, 50), dlg('d', 50, 54)]);
    const en = checkGuardrails(t, { recentFormats: [], utterances: [{ start: 50.5, end: 53, text: 'Hello', lang: 'english' }] });
    expect(en.find((i) => i.rule === 'untranslated-dialogue')?.segmentIds).toEqual(['d']);
    const ko = checkGuardrails(t, { recentFormats: [], utterances: [{ start: 50.5, end: 53, text: '안녕', lang: 'korean' }] });
    expect(ko.find((i) => i.rule === 'untranslated-dialogue')).toBeUndefined();
  });
});

describe('target length', () => {
  it('warns when the total is far from the chosen target', () => {
    const issue = checkGuardrails(base([narr('a', 0, 75, 75)], { targetSec: 60 }), { recentFormats: [] }).find((i) => i.rule === 'length');
    expect(issue?.severity).toBe('warn');
    expect(issue?.message).toContain('목표 1분');
  });
  it('accepts a total close to the target', () => {
    expect(rules(base([narr('a', 0, 124, 124)], { targetSec: 120 }))).not.toContain('length:warn');
  });
  it('allows exactly three minutes', () => {
    expect(rules(base([narr('a', 0, 180, 180)], { targetSec: 180 }))).not.toContain('length:block');
  });
});

describe('silent opening', () => {
  const has = (t: Timeline, utterances: any[]) => checkGuardrails(t, { recentFormats: [], utterances }).some((i) => i.rule === 'silent-opening');
  it('warns when the first dialogue cut has no line in its first second', () => {
    expect(has(base([dlg('a', 0, 4), narr('b', 4, 60, 50)]), [{ start: 2, end: 3, text: '대사' }])).toBe(true);
  });
  it('passes when a line starts right away', () => {
    expect(has(base([dlg('a', 0, 4), narr('b', 4, 60, 50)]), [{ start: 0.3, end: 3, text: '대사' }])).toBe(false);
  });
  it('passes when the opening is narrated with voice', () => {
    expect(has(base([narr('a', 0, 10, 8)]), [])).toBe(false);
  });
  it('warns for a muted narration opening over a quiet scene', () => {
    const t = base([{ id: 'a', type: 'narrate', src: [0, 5], narration: '글', narrationMuted: true }]);
    expect(has(t, [])).toBe(true);
  });
  it('skips the check without transcript data', () => {
    expect(checkGuardrails(base([dlg('a', 0, 4)]), { recentFormats: [] }).some((i) => i.rule === 'silent-opening')).toBe(false);
  });
});
