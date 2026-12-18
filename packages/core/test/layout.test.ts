import { describe, expect, it } from 'vitest';
import { LAYOUT_LIMITS, TimelineSchema, layoutY } from '../src';

describe('text layout', () => {
  it('uses each format default when nothing was moved', () => {
    expect(layoutY('story-recap')).toMatchObject({ titleY: 110, subtitleY: 1400, bottomY: 1680, videoY: 360, videoH: 1240, background: '#000000' });
    expect(layoutY('movie-message')).toMatchObject({ titleY: 200, subtitleY: 1420, bottomY: null, videoY: 520, videoH: 1080, background: null });
  });
  it('applies offsets and keeps text on screen', () => {
    expect(layoutY('story-recap', { titleDy: 300, subtitleDy: -200, bottomDy: 40 })).toMatchObject({ titleY: 410, subtitleY: 1200, bottomY: 1720 });
    expect(layoutY('story-recap', { videoDy: -100 }).videoY).toBe(260);
    expect(layoutY('story-recap', { videoDy: 9999 }).videoY).toBe(1920 - 1240);
    expect(layoutY('movie-message', { videoDy: -9999 }).videoY).toBe(0);
    expect(layoutY('movie-message', { background: '#0b1f3a' }).background).toBe('#0b1f3a');
    const far = layoutY('story-recap', { titleDy: -999, subtitleDy: 999, bottomDy: 999 });
    expect(far.titleY).toBe(LAYOUT_LIMITS.title[0]);
    expect(far.subtitleY).toBe(LAYOUT_LIMITS.subtitle[1]);
    expect(far.bottomY).toBe(LAYOUT_LIMITS.bottom[1]);
  });
  it('is part of the saved script', () => {
    const base = { version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: 'w', source: { width: 1, height: 1, duration: 1, crop: [0, 0, 1, 1] }, segments: [], confirmed: false, overrides: [] };
    expect(TimelineSchema.parse({ ...base, layout: { titleDy: 40 } }).layout).toEqual({ titleDy: 40 });
    expect(() => TimelineSchema.parse({ ...base, layout: { titleDy: 5000 } })).toThrow();
    expect(TimelineSchema.parse({ ...base, layout: { background: '#FFFFFF', videoDy: -40 } }).layout).toEqual({ background: '#FFFFFF', videoDy: -40 });
    expect(() => TimelineSchema.parse({ ...base, layout: { background: 'red; x' } })).toThrow();
  });
});

describe('video focus', () => {
  it('centres by default and slides to the chosen side without leaving black edges', async () => {
    const { coverRect } = await import('../src');
    // 1920x770 원본을 1080x1240 칸에 채움 → 가로로 많이 남음
    const c = coverRect(1920, 770, 1080, 1240);
    expect(c.scale).toBeCloseTo(1240 / 770);
    expect(c.tx).toBeCloseTo(1080 / 2 - 960 * c.scale);
    expect(coverRect(1920, 770, 1080, 1240, 0, 0.5).tx).toBe(0);
    expect(coverRect(1920, 770, 1080, 1240, 1, 0.5).tx).toBeCloseTo(1080 - 1920 * c.scale);
    expect(coverRect(1920, 770, 1080, 1240, 0.5, 0).ty).toBe(0); // 세로는 남는 게 없어 그대로
    expect(c.visible).toEqual({ w: expect.any(Number), h: 1 });
    expect(c.visible.w).toBeCloseTo(1080 / (1920 * c.scale));
  });
  it('stores a global focus and a per-segment focus', async () => {
    const { TimelineSchema } = await import('../src');
    const base = { version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: 'w', source: { width: 1, height: 1, duration: 9, crop: [0, 0, 1, 1] }, confirmed: false, overrides: [] };
    const t = TimelineSchema.parse({ ...base, layout: { focusX: 0.3 }, segments: [{ id: 's1', type: 'dialogue', src: [0, 2], effect: { focus: [0.7, 0.4] } }] });
    expect(t.layout?.focusX).toBe(0.3);
    expect((t.segments[0] as any).effect.focus).toEqual([0.7, 0.4]);
    expect(() => TimelineSchema.parse({ ...base, layout: { focusX: 2 }, segments: [] })).toThrow();
  });
});

describe('text colours', () => {
  it('uses the format defaults and the chosen colours', async () => {
    const { layoutY, TimelineSchema } = await import('../src');
    expect(layoutY('story-recap')).toMatchObject({ titleColor: '#ffffff', accentColor: '#ff3b30', subtitleColor: '#ffd600', bottomColor: '#ffffff' });
    expect(layoutY('movie-message').accentColor).toBe('#ffd600');
    expect(layoutY('story-recap', { subtitleColor: '#00ccff', titleColor: '#111111' })).toMatchObject({ subtitleColor: '#00ccff', titleColor: '#111111' });
    const base = { version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: 'w', source: { width: 1, height: 1, duration: 9, crop: [0, 0, 1, 1] }, segments: [], confirmed: false, overrides: [] };
    expect(() => TimelineSchema.parse({ ...base, layout: { subtitleColor: 'yellow' } })).toThrow();
  });
});

describe('narration vs dialogue subtitles', () => {
  it('uses white Pretendard for dialogue and a bold font for narration by default', async () => {
    const { layoutY } = await import('../src/index');
    const y = layoutY('story-recap');
    expect(y.dialogueColor).toBe('#ffffff');
    expect(y.subtitleColor).toBe('#ffd600');
    expect(y.subtitleFont).toBe('Pretendard');
    expect(y.narrationFont).toBe('Black Han Sans');
  });
  it('lets narration and dialogue subtitles use their own fonts', async () => {
    const { layoutY } = await import('../src/index');
    const y = layoutY('story-recap', { subtitleFont: 'Noto Sans KR', narrationFont: 'Jua' });
    expect([y.subtitleFont, y.narrationFont]).toEqual(['Noto Sans KR', 'Jua']);
    expect(layoutY('story-recap', { subtitleFont: 'Gothic A1' }).narrationFont).toBe('Black Han Sans');
  });
  it('only accepts known fonts', async () => {
    const { LayoutSchema, FONTS } = await import('../src/index');
    expect(FONTS.length).toBeGreaterThanOrEqual(14);
    expect(LayoutSchema.safeParse({ titleFont: 'Do Hyeon' }).success).toBe(true);
    expect(LayoutSchema.safeParse({ titleFont: 'Comic Sans' }).success).toBe(false);
  });
});

describe('accent and narration sizing', () => {
  it('follows the title font and 100% by default, and can be set apart', async () => {
    const { layoutY, LayoutSchema } = await import('../src/index');
    const d = layoutY('story-recap', { titleFont: 'Jua' });
    expect([d.accentFont, d.accentScale]).toEqual(['Jua', 1]);
    const c = layoutY('story-recap', { accentFont: 'Gaegu', accentSize: 130, subtitleSize: 70 });
    expect([c.accentFont, c.accentScale, c.narrationSize]).toEqual(['Gaegu', 1.3, 70]);
    expect(layoutY('story-recap', { narrationSize: 80 }).narrationSize).toBe(80);
    expect(LayoutSchema.safeParse({ accentSize: 250 }).success).toBe(false);
  });
});

describe('바로 만들기 화면 구성', () => {
  it('영상 칸 높이·확대 배율을 반영한다', async () => {
    const { QUICK_LAYOUT, layoutY } = await import('../src');
    const y = layoutY('story-recap', QUICK_LAYOUT, 'reference-story');
    expect(y.videoY).toBe(605);
    expect(y.videoH).toBe(710);
    expect(y.videoZoom).toBe(1.4);
    expect(y.titleY).toBe(270);
    // 대사 자막은 영상 위 하단, 내레이션은 영상 밖 아래, 그 아래 작품 제목
    expect(y.subtitleY).toBe(1230);
    expect(y.subtitleY + Math.round(y.subtitleSize * 1.22)).toBeLessThanOrEqual(y.videoY + y.videoH);
    expect(y.narrationY).toBe(1362);
    expect(y.narrationY).toBeGreaterThan(y.videoY + y.videoH);
    expect(layoutY('story-recap', { ...QUICK_LAYOUT, showBottom: true }, 'reference-story').bottomY).toBe(1528);
    expect(layoutY('story-recap', {}, 'reference-story').videoH).toBe(640);
  });
});

it('강조 제목·내레이션 자막 위치는 제목·대사 자막을 따라가고 따로 더 옮길 수 있다', () => {
  const base = layoutY('story-recap', {}, 'reference-story');
  expect(base.accentY).toBe(160 + Math.round(92 * 1.22));
  expect(base.narrationY).toBe(base.subtitleY);
  expect(base.accentDy).toBe(0);
  const moved = layoutY('story-recap', { titleDy: 40, accentDy: 30, subtitleDy: -100, narrationDy: 200 }, 'reference-story');
  expect(moved.accentY).toBe(200 + Math.round(92 * 1.22) + 30);
  expect(moved.accentDy).toBe(30);
  expect(moved.narrationY).toBe(1140 + 200);
});

it('참고 스타일은 showBottom일 때만 최하단 작품 제목 자리가 있다', () => {
  expect(layoutY('story-recap', {}, 'reference-story').bottomY).toBeNull();
  expect(layoutY('story-recap', { showBottom: true }, 'reference-story').bottomY).toBe(1770);
  expect(layoutY('story-recap', { showBottom: true, bottomDy: -100 }, 'reference-story').bottomY).toBe(1670);
});
