import { describe, expect, it } from 'vitest';
import { segmentDuration, parseTimeline, type Timeline } from '@cutlab/core';
import { buildSubtitles } from '../src/fit';
import { boardState, noteState, posterState, stickerState } from '../src/fx';

const base: Timeline = {
  version: 2,
  format: 'story-recap',
  title: ['a', 'b'],
  workTitle: 'W',
  source: { width: 1920, height: 1080, duration: 100, crop: [0, 0, 1920, 1080] },
  segments: [
    { id: 'd1', type: 'dialogue', src: [10, 12] },
    { id: 'd2', type: 'dialogue', src: [20, 22], effect: { speed: 0.5 } },
  ],
  confirmed: false,
  overrides: [],
};

describe('슬로우모션(effect.speed)', () => {
  it('구간 길이가 원본 길이÷speed가 된다', () => {
    expect(segmentDuration(base.segments[1])).toBe(4);
  });
  it('느린 구간의 자막 시각도 늘어난다', () => {
    const cues = buildSubtitles(base, [{ start: 21, end: 21.5, text: '쾅' }]);
    expect(cues[0]).toMatchObject({ start: 4, end: 5 });
  });
  it('0.25보다 느린 값은 거절한다', () => {
    const bad = { ...base, segments: [{ id: 'x', type: 'dialogue', src: [1, 2], effect: { speed: 0.1 } }] };
    expect(() => parseTimeline(bad)).toThrow();
  });
});

describe('스티커', () => {
  const s = { at: 1, dur: 1.5 };
  it('시간 밖에서는 안 보인다', () => {
    expect(stickerState(s, 0.9)).toBeNull();
    expect(stickerState(s, 2.5)).toBeNull();
  });
  it('튀어나왔다가 1배로 앉고 끝에서 사라진다', () => {
    expect(stickerState(s, 1.25)!.scale).toBeCloseTo(1.25);
    expect(stickerState(s, 1.8)!.scale).toBe(1);
    expect(stickerState(s, 2.45)!.opacity).toBeLessThan(0.5);
  });
  it('타임라인에 스티커를 넣을 수 있다', () => {
    const t = parseTimeline({ ...base, stickers: [{ text: '쾅!', kind: 'burst', at: 1, dur: 1, x: 540, y: 900 }] });
    expect(t.stickers).toHaveLength(1);
  });
});

describe('명대사 모음집 스티커', () => {
  it('글귀 카드는 40자까지, 다른 스티커는 12자까지', () => {
    const note = { text: '어른이 물러서면, 아이들은 선을 배우지 못한다', kind: 'note', at: 0, dur: 2, x: 540, y: 1420 };
    expect(parseTimeline({ ...base, stickers: [note] }).stickers).toHaveLength(1);
    expect(() => parseTimeline({ ...base, stickers: [{ ...note, kind: 'tag' }] })).toThrow();
  });
  it('글귀 카드는 떠오르며 나타났다 사라진다', () => {
    expect(noteState({ at: 1, dur: 2 }, 0.5)).toBeNull();
    expect(noteState({ at: 1, dur: 2 }, 1.1)!.y).toBeGreaterThan(0);
    expect(noteState({ at: 1, dur: 2 }, 2)).toEqual({ y: 0, opacity: 1 });
    expect(noteState({ at: 1, dur: 2 }, 2.9)!.opacity).toBeLessThan(0.5);
  });
});

describe('순위표', () => {
  const shows = [{ at: 0, dur: 2, filled: 0 }, { at: 10, dur: 1.5, filled: 1 }];
  it('보여 주는 때에만 나타나고, 새 항목은 밀려 들어온다', () => {
    expect(boardState(shows, 5)).toBeNull();
    expect(boardState(shows, 1)).toMatchObject({ filled: 0, enter: 1 });
    expect(boardState(shows, 10.3)!.enter).toBeCloseTo(0);
    expect(boardState(shows, 11)!.enter).toBe(1);
  });
  it('타임라인에 순위표를 넣을 수 있다', () => {
    const t = parseTimeline({ ...base, rankBoard: { items: [{ rank: 5, text: '선생님은 선생님답게' }], shows } });
    expect(t.rankBoard!.items[0].rank).toBe(5);
  });
});

describe('자막 구절 나누기', () => {
  it('긴 내레이션은 쉼표에서 먼저 끊는다', () => {
    const t = { ...base, editingPreset: 'reference-story' as const, segments: [
      { id: 'f', type: 'freeze' as const, src: 1, dur: 5, narration: '말이 안 통하는 가해자에겐, 더 강한 방법도 쓰겠다는 경고예요.', narrationMuted: true },
    ] };
    const texts = buildSubtitles(t, []).map((c) => c.text.replace(/[\[\]]/g, ''));
    expect(texts[0]).toBe('말이 안 통하는 가해자에겐,');
  });
  it('짧은 대사는 쉼표가 있어도 그대로', () => {
    const t = { ...base, editingPreset: 'reference-story' as const };
    const texts = buildSubtitles(t, [{ start: 10.2, end: 11.5, text: '아, 뭐야 이거' }]).map((c) => c.text);
    expect(texts).toEqual(['아, 뭐야 이거']);
  });
});

describe('다 찬 순위표(마무리)', () => {
  it('새로 들어오는 줄 없이 바로 다 보인다', () => {
    expect(boardState([{ at: 0, dur: 3, filled: 5, settled: true }], 0.3)).toMatchObject({ enter: 1, settled: true });
  });
});

describe('순위표 전환', () => {
  it('이어지는 표는 깜빡이지 않고, 순위 소개 표는 끝에서 확대되며 사라진다', () => {
    const shows = [{ at: 0, dur: 2, filled: 0 }, { at: 2, dur: 1.5, filled: 0, focus: 5, exit: 'zoom' as const }];
    expect(boardState(shows, 1.95)!.opacity).toBe(1);
    expect(boardState(shows, 2.02)!.opacity).toBe(1);
    expect(boardState(shows, 2.1)!.slot).toBeGreaterThan(0);
    expect(boardState(shows, 2.1)!.enter).toBe(0);
    expect(boardState(shows, 3.0)).toMatchObject({ focus: 5, exit: 0, opacity: 1, slot: 1, enter: 1 });
    const end = boardState(shows, 3.45)!;
    expect(end.exit).toBeGreaterThan(0.6);
    expect(end.opacity).toBeLessThan(0.3);
  });
});

describe('포스터 소개', () => {
  it('포스터가 먼저 떠오르고 글자가 따라오며, 끝에서 사라진다', () => {
    expect(posterState({ at: 0, dur: 5 }, -0.1)).toBeNull();
    const early = posterState({ at: 0, dur: 5 }, 0.3)!;
    expect(early.enter).toBeGreaterThan(early.text);
    expect(posterState({ at: 0, dur: 5 }, 2)).toMatchObject({ enter: 1, text: 1, opacity: 1 });
    expect(posterState({ at: 0, dur: 5 }, 4.9)!.opacity).toBeLessThan(0.5);
  });
});
