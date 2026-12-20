import { describe, expect, it } from 'vitest';
import { funSegments, layoutFun, parseTimeline, type Timeline } from '../src/index';

const items = [
  { src: [100, 106] as [number, number], label: '장식용 과일', punch: 3, sticker: '장식용 아님', quip: '의원님 댁 과일, 맛은 확실히 봤네요.' },
  { src: [200, 204] as [number, number], label: '엘리베이터', punch: 2.5, sticker: 'ㅋㅋㅋ', quip: '버튼도 참교육이에요.' },
];
const base = (): Timeline => ({
  version: 2, format: 'story-recap', editingPreset: 'reference-story', category: 'fun',
  title: ['참교육', '[빵 터지는 장면 모음]'], workTitle: '참교육',
  source: { width: 1920, height: 906, duration: 3000, crop: [0, 0, 1920, 906] },
  segments: funSegments('진지한 줄만 알았죠?', items, '어떤 장면이 제일 웃겼나요?'),
  fun: { intro: '진지한 줄만 알았죠?', outro: '어떤 장면이 제일 웃겼나요?', items: items.map(({ src: _s, ...r }) => r) },
  confirmed: false, overrides: [],
});
const voiced = (t: Timeline, ms: number): Timeline => ({
  ...t,
  segments: t.segments.map((s) => (s.type === 'freeze' && s.narration ? { ...s, audio: { file: `${s.id}.mp3`, durationMs: ms, textHash: 'h' } } : s)),
});

describe('재미 요소(웃긴 장면 모음)', () => {
  it('장면마다 펀치라인에 확대·팝을 넣고, 마지막 장면 뒤에는 한마디 없이 마무리', () => {
    const segs = funSegments('소개', items, '마무리');
    expect(segs.map((s) => s.id)).toEqual(['lead', 'intro', 'k1', 'j1', 'k2', 'outro']);
    const k1 = segs.find((s) => s.id === 'k1')!;
    expect(k1.fx).toEqual([{ type: 'punch', at: 3 }]);
    expect(k1.sfx).toEqual([{ name: 'pop', at: 3 }]);
    const j1 = segs.find((s) => s.id === 'j1')!;
    expect(j1.type === 'freeze' && [j1.narration, j1.voiceEmotion]).toEqual(['의원님 댁 과일, 맛은 확실히 봤네요.', 'cheerful']);
  });
  it('음성 길이로 한마디 길이를 맞추고, 펀치라인 시각에 밈 스티커를 띄운다', () => {
    const t = parseTimeline(layoutFun(voiced(base(), 2000)));
    const j1 = t.segments.find((s) => s.id === 'j1')!;
    expect(j1.type === 'freeze' && j1.dur).toBeCloseTo(2.25);
    // lead 0.5 + intro 2.3 → k1 시작 2.8, 펀치 3초 뒤
    expect(t.stickers!.map((s) => [s.text, s.kind, s.at])).toEqual([['장식용 아님', 'tag', 5.8], ['ㅋㅋㅋ', 'burst', 2.8 + 6 + 2.25 + 2.5]]);
  });
});
