import { describe, expect, it } from 'vitest';
import type { Timeline } from '@cutlab/core';
import { buildSubtitles, findTextOverflow, fitLines } from '../src/fit';

describe('fitLines', () => {
  it('wraps a long title into two lines without exceeding base size', () => {
    const r = fitLines('현실이 버거울수록 동심을 잃지 말아야 하는 진짜 이유를 아시나요', {
      maxWidth: 980, base: 92, min: 60, maxLines: 2,
    });
    expect(r.lines.length).toBe(2);
    expect(r.fontSize).toBeLessThanOrEqual(92);
    expect(r.overflow).toBe(false);
  });
  it('keeps a short title on one line at base size', () => {
    const r = fitLines('핏줄이 웬수다', { maxWidth: 980, base: 92, min: 60, maxLines: 2 });
    expect(r).toEqual({ lines: ['핏줄이 웬수다'], fontSize: 92, overflow: false });
  });
  it('flags overflow when text cannot fit at minimum size', () => {
    const r = fitLines('가'.repeat(120), { maxWidth: 980, base: 64, min: 48, maxLines: 2 });
    expect(r.overflow).toBe(true);
    expect(r.lines.length).toBeLessThanOrEqual(2);
  });
});

describe('buildSubtitles', () => {
  const t: Timeline = {
    version: 2,
    format: 'story-recap',
    title: ['a', 'b'],
    workTitle: 'W',
    source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
    segments: [
      {
        id: 'n', type: 'narrate', src: [10, 16], caption: 'auto',
        narration: '첫 문장입니다. 두 번째 문장은 조금 더 깁니다.',
        audio: { file: 'f', durationMs: 6000, textHash: 'h' },
      },
      { id: 'd', type: 'dialogue', src: [16, 19] },
    ],
    confirmed: false,
    overrides: [],
  };
  const utterances = [{ start: 16.2, end: 18.5, text: '비밀번호는 50 71 16' }];

  it('splits narration into contiguous sentence cues on output time', () => {
    const subs = buildSubtitles(t, utterances);
    const narr = subs.filter((s) => s.end <= 6.0001);
    expect(narr.map((s) => s.text)).toEqual(['첫 문장입니다.', '두 번째 문장은 조금 더 깁니다.']);
    expect(narr[0].start).toBe(0);
    expect(narr[1].start).toBeCloseTo(narr[0].end);
  });
  it('maps dialogue utterances to output time', () => {
    const d = buildSubtitles(t, utterances).find((s) => s.text.startsWith('비밀번호'));
    expect(d?.start).toBeCloseTo(6.2);
    expect(d?.end).toBeCloseTo(8.5);
  });
  it('참고 스타일 자막을 구절별로 수정하고 추가한다', () => {
    const reference: Timeline = {
      ...t, editingPreset: 'reference-story',
      subtitleOverrides: { 'n:0': '수정한 [제목]' },
      customSubtitles: [{ id: 'custom-1', start: 2, end: 3, text: '추가 자막' }],
    };
    const cues = buildSubtitles(reference, utterances);
    expect(cues.find((cue) => cue.id === 'n:0')?.text).toBe('수정한 [제목]');
    expect(cues.find((cue) => cue.id === 'custom-1')).toEqual({ id: 'custom-1', start: 2, end: 3, text: '추가 자막' });
    expect(buildSubtitles({ ...reference, subtitleOverrides: { 'n:0': '' } }, utterances).find((cue) => cue.id === 'n:0')?.text).toBe('');
  });

  it('uses dialogue caption override when present', () => {
    const t2 = { ...t, segments: [t.segments[0], { ...t.segments[1], caption: '번역된 대사' }] } as Timeline;
    expect(buildSubtitles(t2, utterances).at(-1)?.text).toBe('번역된 대사');
  });
});

describe('findTextOverflow', () => {
  const t = (title: [string, string]): Timeline => ({
    version: 2, format: 'story-recap', title, workTitle: '작품',
    source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
    segments: [], confirmed: false, overrides: [],
  });
  it('flags a title line too long for one line', () => {
    expect(findTextOverflow(t(['가'.repeat(30), '짧음']), [])).toEqual(['제목 1줄']);
  });
  it('flags subtitles that do not fit two lines', () => {
    expect(findTextOverflow(t(['짧음', '짧음']), [{ start: 0, end: 1, text: '가'.repeat(80) }])).toEqual(['자막 0.0초']);
  });
  it('returns nothing for normal text', () => {
    expect(findTextOverflow(t(['짧은 제목', '둘째 [줄]']), [{ start: 0, end: 1, text: '보통 자막' }])).toEqual([]);
  });
});

describe('subtitle kinds', () => {
  it('marks narration and dialogue cues so they can be styled apart', () => {
    const t: Timeline = {
      version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: 'W',
      source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
      segments: [
        { id: 'n', type: 'narrate', src: [0, 4], caption: 'auto', narration: '내레이션.', audio: { file: 'f', durationMs: 3000, textHash: 'h' } },
        { id: 'd', type: 'dialogue', src: [4, 7] },
      ],
      confirmed: false, overrides: [],
    };
    const cues = buildSubtitles(t, [{ start: 4.5, end: 6, text: '대사' }]);
    expect(cues.map((c) => c.kind)).toEqual(['narration', 'dialogue']);
  });
});

it('바로 만들기는 내레이션 구간 밑의 원본 대사도 대사 자막으로 넣고, 지어낸 인식 결과는 뺀다', () => {
  const t = {
    version: 2, editingPreset: 'reference-story', format: 'story-recap', title: ['a', 'b'], workTitle: '',
    source: { width: 1920, height: 1080, duration: 100, crop: [0, 0, 1920, 1080] },
    segments: [
      { id: 's1', type: 'dialogue', src: [10, 14] },
      { id: 's2', type: 'narrate', src: [20, 26], narration: '그곳에 교권보호국이 나타났습니다.', caption: 'auto' },
    ],
    targetSec: 60, confirmed: false, overrides: [],
  } as never as import('@cutlab/core').Timeline;
  const utter = [
    { start: 11, end: 13, text: '당신 뭐야?' },
    { start: 12, end: 14, text: '⠁무언의 모습을 갈라 비추기⠁' },
    { start: 21, end: 23, text: '선생님이야?' },
  ];
  const cues = buildSubtitles(t, utter);
  expect(cues.map((c) => `${c.kind}:${c.text}`)).toEqual(['dialogue:당신 뭐야?', 'narration:그곳에 교권보호국이 나타났습니다.', 'dialogue:선생님이야?']);
  // 내레이션 자막 번호는 그대로(대사 자막은 뒤에 붙는다)
  expect(cues.find((c) => c.text === '선생님이야?')?.id).toBe('s2:1');
  expect(cues.find((c) => c.text === '선생님이야?')?.start).toBe(5);
});
