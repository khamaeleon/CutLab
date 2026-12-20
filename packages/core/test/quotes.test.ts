import { describe, expect, it } from 'vitest';
import { contentDuration, layoutQuotes, parseTimeline, quotesSegments, rankCall, rankHandoff, type Timeline } from '../src/index';

const items = [
  { rank: 2, src: [100, 104] as [number, number], label: '니가 만든 지옥이야', explain: '남한테 준 고통, 이제 너도 겪어 보라는 거죠.' },
  { rank: 1, src: [200, 206] as [number, number], label: '어른이 애들을 무서워하면', explain: '어른이 물러서면, 아이들은 선을 몰라요.' },
];
const base = (segments = quotesSegments('오늘 가져온 명대사는요, 참교육이에요.', items)): Timeline => ({
  version: 2, format: 'story-recap', editingPreset: 'reference-story', category: 'quotes',
  title: ['참교육 명대사', '[TOP 2]'], workTitle: '참교육',
  source: { width: 1920, height: 906, duration: 3000, crop: [0, 0, 1920, 906] },
  segments, quotes: { intro: '소개', items: items.map(({ rank, label, explain }) => ({ rank, label, explain })) },
  confirmed: false, overrides: [],
});
const voiced = (t: Timeline, ms: number): Timeline => ({
  ...t,
  segments: t.segments.map((s) => (s.type === 'freeze' && s.narration ? { ...s, audio: { file: `${s.id}.mp3`, durationMs: ms, textHash: 'h' } } : s)),
});

describe('명대사 모음집', () => {
  it('첫 순위는 예고를 활기차게 읽고, 다음 순위는 앞 뜻풀이 끝에 이어 말한다', () => {
    const segs = quotesSegments('소개', [{ ...items[0], call: '먼저 2위! 차가운 마지막 경고예요.' }, items[1]]);
    expect(segs.map((s) => s.id)).toEqual(['lead', 'intro', 'c1', 'q1', 'f1', 'c2', 'q2', 'f2']);
    const c1 = segs.find((s) => s.id === 'c1')!;
    expect(c1.type === 'freeze' && [c1.narration, c1.voiceEmotion, c1.caption]).toEqual(['먼저 2위! 차가운 마지막 경고예요.', 'cheerful', '']);
    // 다음 순위 소개는 목소리 없이 순위표와 효과음만
    const c2 = segs.find((s) => s.id === 'c2')!;
    expect(c2.type === 'freeze' && c2.narration).toBeUndefined();
    const f1 = segs.find((s) => s.id === 'f1')!;
    expect(f1.type === 'freeze' && f1.narration).toBe('남한테 준 고통, 이제 너도 겪어 보라는 거죠. 그리고 대망의 1위!');
    // 마지막 순위 뜻풀이에는 안내를 붙이지 않는다
    const f2 = segs.find((s) => s.id === 'f2')!;
    expect(f2.type === 'freeze' && f2.narration).toBe(items[1].explain);
    expect(rankCall(3)).toBe('먼저 3위!');
    expect(rankHandoff(4)).toBe('자, 4위 갑니다!');
  });
  it('순위 칸이 생길 때 띠링(순위 발표) 효과음을 넣는다', () => {
    const t = layoutQuotes(voiced(base(), 2000));
    const c2 = t.segments.find((s) => s.id === 'c2')!;
    expect(c2.sfx?.map((x) => x.name)).toEqual(['reveal', 'swish']);
    expect(c2.type === 'freeze' && c2.dur).toBeCloseTo(1.7);
  });
  it('음성 길이로 멈춤 화면을 늘리고, 순위 배지·순위표 시각을 다시 맞춘다', () => {
    const t = parseTimeline(layoutQuotes(voiced(base(), 2000)));
    const f1 = t.segments.find((s) => s.id === 'f1')!;
    expect(f1.type === 'freeze' && f1.dur).toBeCloseTo(0.1 + 2 + 0.15);
    // 순위 소개는 칸이 생기고 대사가 밀려 들어올 시간만큼은 머문다
    const c1 = t.segments.find((s) => s.id === 'c1')!;
    expect(c1.type === 'freeze' && c1.dur).toBeCloseTo(Math.max(1.7, 2 + 0.55));
    // 빈 순위표 → [순위 소개: 그 순위 칸이 생기고 대사 공개 → 확대 퇴장] × 순위(뜻풀이 뒤에는 표가 안 나온다)
    const shows = [...t.rankBoard!.shows].sort((a, b) => a.at - b.at);
    expect(shows.map((s) => [s.filled, s.focus ?? null, s.exit ?? null])).toEqual([[0, null, null], [0, 2, 'zoom'], [1, 1, 'zoom']]);
    expect(t.rankBoard!.items.map((x) => x.rank)).toEqual([2, 1]);
    // 순위 소개는 순위표 위에서(폭발 스티커 없음), 대사 장면은 확대되며 들어온다
    expect(t.stickers!.some((s) => s.kind === 'burst')).toBe(false);
    expect(t.stickers!.filter((s) => s.kind === 'rank').map((s) => s.text)).toEqual(['2위', '1위']);
    expect(t.segments.find((s) => s.id === 'q1')!.effect?.transition).toBe('zoom');
    // 순위 소개가 끝나는 때 대사 장면이 시작
    const q1 = t.segments.findIndex((s) => s.id === 'q1');
    const startOf = (i: number) => t.segments.slice(0, i).reduce((a, s) => a + (s.type === 'freeze' ? s.dur : s.src[1] - s.src[0]), 0);
    expect(shows[1].at + shows[1].dur).toBeCloseTo(startOf(q1));
  });
  it('명대사 정보가 없으면 그대로 둔다', () => {
    const t = { ...base(), quotes: undefined };
    expect(layoutQuotes(t)).toBe(t);
  });
});

describe('명대사 마무리', () => {
  it('1위 뒤에 다 찬 순위표와 시청자 질문으로 끝낸다', () => {
    const segs = quotesSegments('소개', items, '여러분은 몇 위가 제일 와닿으셨나요? 댓글로 알려 주세요!');
    expect(segs.at(-1)).toMatchObject({ id: 'outro', type: 'freeze', voiceEmotion: 'cheerful', caption: 'auto' });
    const t = parseTimeline(layoutQuotes(voiced(base(segs), 3000)));
    const last = t.rankBoard!.shows.at(-1)!;
    expect(last).toMatchObject({ filled: 2, settled: true });
    expect(last.at + last.dur).toBeCloseTo(contentDuration(t));
    const outro = t.segments.at(-1)!;
    expect(outro.type === 'freeze' && outro.dur).toBeCloseTo(3 + 0.3 + 0.6);
  });
});

describe('작품 포스터 소개', () => {
  it('포스터가 있으면 소개 동안 빈 순위표 대신 포스터를 보여 준다', () => {
    const t = parseTimeline(layoutQuotes(voiced({ ...base(), workPoster: { file: 'work-poster.jpg', aspect: 2 / 3, year: '2026' } }, 2000)));
    const lead = t.segments.find((s) => s.id === 'lead')!;
    const intro = t.segments.find((s) => s.id === 'intro')!;
    const dur = (lead.type === 'freeze' ? lead.dur : 0) + (intro.type === 'freeze' ? intro.dur : 0);
    expect(t.workPoster).toMatchObject({ at: 0, year: '2026' });
    expect(t.workPoster!.dur).toBeCloseTo(dur + 0.35);
    expect(t.rankBoard!.shows.some((s) => s.filled === 0 && s.focus === undefined)).toBe(false);
  });
});
