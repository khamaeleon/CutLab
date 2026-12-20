import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildApp } from '../src/app';
import * as library from '../src/library';
import * as store from '../src/store';
import { analyzeQuotes, cleanQuotes } from '../src/ai/quotes';
import { useTempHome } from './helpers';

async function readyItem() {
  const item = await library.createPending('archive', '원본', { title: '원본', license: 'Public Domain', sourceUrl: 'https://example.org', sourceName: '원본' });
  await mkdir(library.libraryDir(item.id), { recursive: true });
  await writeFile(join(library.libraryDir(item.id), 'source.mp4'), 'test');
  await library.updateItem(item.id, { status: 'ready', file: 'source.mp4', duration: 600 });
  return item;
}

describe('영상 종류(카테고리)', () => {
  beforeEach(() => { useTempHome(); });
  it('정보성(명대사)·재미 요소를 고르면 프로젝트에 남기고, 모르는 종류는 거절한다', async () => {
    const item = await readyItem();
    // 파이프라인은 바로 끝난 것으로(오류 상태면 바로 만들기가 렌더링 없이 멈춘다)
    const app = buildApp({ runPipeline: async (id) => { await store.updateProject(id, { status: 'error', error: '테스트' }); }, render: async () => 'output.mp4' });
    const settle = (id: string) => vi.waitFor(async () => expect((await store.getProject(id)).status).toBe('error'));
    try {
      const fun = await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id, category: 'fun' } });
      expect(fun.statusCode).toBe(202);
      expect((await store.getProject(fun.json().id)).category).toBe('fun');
      expect((await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id, category: 'x' } })).statusCode).toBe(400);
      const res = await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id, category: 'quotes' } });
      expect(res.statusCode).toBe(202);
      expect((await store.getProject(res.json().id)).category).toBe('quotes');
      const recap = await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id } });
      expect((await store.getProject(recap.json().id)).category).toBeUndefined();
      await settle(res.json().id);
      await settle(fun.json().id);
      await settle(recap.json().id);
    } finally { await app.close(); }
  });
});

describe('명대사 고르기', () => {
  beforeEach(() => { useTempHome(); });
  it('순위 중복·겹침·너무 긴 구간을 버리고 5위부터 정렬한다', () => {
    const q = (rank: number, start: number, end: number) => ({ rank, start, end, label: `l${rank}`, explain: 'e', call: '' });
    const out = cleanQuotes([q(1, 10, 15), q(5, 100, 104), q(3, 12, 14), q(4, 200, 230), q(5, 300, 303), q(2, 400, 404)], 1000);
    expect(out.map((x) => x.rank)).toEqual([5, 2, 1]);
  });
  it('AI가 고른 명대사로 순위표 구성의 타임라인을 만든다', async () => {
    const item = await readyItem();
    const p = await store.createProject({ file: join(library.libraryDir(item.id), 'source.mp4'), work: { title: '참교육' }, prompt: '', editingPreset: 'reference-story', category: 'quotes' });
    await store.saveJson(p.id, 'preprocess.json', { crop: [0, 0, 1920, 1080], cuts: [], keyframes: [], proxy: 'proxy.mp4', audio: 'audio.mp3', duration: 600, width: 1920, height: 1080 });
    await store.saveJson(p.id, 'utterances.json', [
      { start: 10, end: 13, text: '어른이 애들을 무서워하면요.' }, { start: 13.2, end: 15, text: '세상은 망하는 겁니다.' },
      { start: 100, end: 103, text: '니가 만든 지옥이야.' }, { start: 200, end: 203, text: '반성은 몸으로 하는 거야.' },
    ]);
    const answer = {
      intro: '오늘 가져온 명대사는요, 참교육이에요!',
    outro: '여러분은 몇 위가 제일 와닿으셨나요?',
      quotes: [
        { rank: 1, start: 10, end: 15, label: '어른이 애들을 무서워하면', explain: '어른이 물러서면, 아이들은 선을 몰라요.', call: '' },
        { rank: 3, start: 200, end: 203, label: '반성은 몸으로', explain: '말 말고, 행동으로 책임지라는 거죠.', call: '먼저 3위! 교실이 얼어붙은 한마디예요.' },
        { rank: 2, start: 100, end: 103, label: '니가 만든 지옥이야', explain: '받은 만큼, 돌려받는 거죠.', call: '' },
      ],
    };
    const create = vi.fn(async () => ({ output_text: JSON.stringify(answer), usage: { input_tokens: 10, output_tokens: 10 } }));
    const t = await analyzeQuotes(p.id, { client: { responses: { create } } });
    expect(t.category).toBe('quotes');
    expect(t.title).toEqual(['참교육 명대사', '[TOP 3]']);
    expect(t.quotes!.items.map((x) => x.rank)).toEqual([3, 2, 1]);
    expect(t.segments.filter((s) => s.type === 'dialogue').length).toBe(3);
    expect(t.rankBoard!.shows[0].filled).toBe(0);
    expect(t.segments.at(-1)!.id).toBe('outro');
    // 첫 순위는 AI 예고 문장, 다음 순위는 앞 뜻풀이 끝에 이어 말한다
    const c1 = t.segments.find((s) => s.id === 'c1')!;
    expect(c1.type === 'freeze' && c1.narration).toBe('먼저 3위! 교실이 얼어붙은 한마디예요.');
    const f1 = t.segments.find((s) => s.id === 'f1')!;
    expect(f1.type === 'freeze' && f1.narration).toBe('말 말고, 행동으로 책임지라는 거죠. 이제 2위예요!');
    expect(t.quotes!.outro).toBe('여러분은 몇 위가 제일 와닿으셨나요?');
    expect((await store.loadTimeline(p.id))!.quotes).toBeTruthy();
  });
});

describe('TMDB 포스터', () => {
  it('큰 포스터 주소를 알려 주고, TMDB 이미지가 아니면 받지 않는다', async () => {
    const { getTmdbDetails, downloadTmdbPoster } = await import('../src/tmdb');
    process.env.TMDB_API_READ_ACCESS_TOKEN = process.env.TMDB_API_READ_ACCESS_TOKEN || 'test';
    const fake = vi.fn(async () => new Response(JSON.stringify({ name: '참교육', first_air_date: '2026-01-01', poster_path: '/abc.jpg', credits: { cast: [], crew: [] } }), { status: 200 }));
    const d = await getTmdbDetails('tv', 276161, fake as unknown as typeof fetch);
    expect(d.posterLargeUrl).toBe('https://image.tmdb.org/t/p/w780/abc.jpg');
    await expect(downloadTmdbPoster('https://evil.example/w780/abc.jpg', '/tmp/x.jpg')).rejects.toThrow('TMDB 이미지 주소가 아니에요');
  });
});

describe('명장면 TOP 5', () => {
  beforeEach(() => { useTempHome(); });
  it('영상 종류로 명장면을 받는다', async () => {
    const item = await readyItem();
    const app = buildApp({ runPipeline: async (id) => { await store.updateProject(id, { status: 'error', error: '테스트' }); }, render: async () => 'output.mp4' });
    try {
      const res = await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id, category: 'scenes' } });
      expect(res.statusCode).toBe(202);
      expect((await store.getProject(res.json().id)).category).toBe('scenes');
      await vi.waitFor(async () => expect((await store.getProject(res.json().id)).status).toBe('error'));
    } finally { await app.close(); }
  });
  it('장면 그림을 함께 보내 명장면을 고르고, 제목·종류를 명장면으로 만든다', async () => {
    const item = await readyItem();
    const p = await store.createProject({ file: join(library.libraryDir(item.id), 'source.mp4'), work: { title: '참교육' }, prompt: '', editingPreset: 'reference-story', category: 'scenes' });
    const kf = join(store.projectDir(p.id), 'k_10.jpg');
    await writeFile(kf, 'jpg');
    await store.saveJson(p.id, 'preprocess.json', { crop: [0, 0, 1920, 1080], cuts: [10, 20], keyframes: [{ t: 10, file: kf }], proxy: 'proxy.mp4', audio: 'audio.mp3', duration: 600, width: 1920, height: 1080 });
    await store.saveJson(p.id, 'utterances.json', [{ start: 12, end: 14, text: '쾅!' }]);
    const answer = {
      intro: '드라마 참교육, 다들 보셨죠? 그런데 우리가 놓쳤을 수도 있는 명장면들이 있어요.',
      outro: '여러분은 몇 위 장면이 제일 짜릿하셨나요?',
      quotes: [
        { rank: 3, start: 10, end: 18, label: '책상 쾅! 첫 참교육', explain: '교실이 얼어붙었죠, 진짜 짜릿해요.', call: '먼저 3위! 모든 게 시작된 순간이에요.' },
        { rank: 2, start: 100, end: 108, label: '라이터 하나의 반전', explain: '판이 뒤집히죠, 숨 막혀요.', call: '' },
        { rank: 1, start: 200, end: 210, label: '니가 만든 지옥', explain: '그대로 돌려주죠, 이게 핵심이에요.', call: '' },
      ],
    };
    const create = vi.fn(async (_args: any) => ({ output_text: JSON.stringify(answer), usage: { input_tokens: 10, output_tokens: 10 } }));
    const t = await analyzeQuotes(p.id, { client: { responses: { create } } });
    expect(t.category).toBe('scenes');
    expect(t.title).toEqual(['참교육 명장면', '[TOP 3]']);
    const sent = create.mock.calls[0][0].input;
    expect(sent[0].content).toContain('명장면 모음집 규칙');
    expect(sent[1].content.some((c: { type: string }) => c.type === 'input_image')).toBe(true);
  });
});

describe('재미 요소 고르기', () => {
  beforeEach(() => { useTempHome(); });
  it('겹치거나 너무 긴 장면을 버리고 원본 순서로, 펀치라인은 장면 안으로', async () => {
    const { cleanFun } = await import('../src/ai/fun');
    const it_ = (start: number, end: number, punch: number) => ({ start, end, label: 'l', punch, sticker: 'ㅋㅋㅋ', quip: '' });
    const out = cleanFun([it_(300, 305, 2), it_(100, 106, 99), it_(102, 104, 1), it_(500, 530, 3)], 1000);
    expect(out.map((x) => x.src[0])).toEqual([100, 300]);
    expect(out[0].punch).toBeCloseTo(5.7);
  });
  it('AI가 고른 웃긴 장면으로 장면 모음 타임라인을 만든다', async () => {
    const { analyzeFun } = await import('../src/ai/fun');
    const item = await readyItem();
    const p = await store.createProject({ file: join(library.libraryDir(item.id), 'source.mp4'), work: { title: '참교육' }, prompt: '', editingPreset: 'reference-story', category: 'fun' });
    await store.saveJson(p.id, 'preprocess.json', { crop: [0, 0, 1920, 1080], cuts: [], keyframes: [], proxy: 'proxy.mp4', audio: 'audio.mp3', duration: 600, width: 1920, height: 1080 });
    await store.saveJson(p.id, 'utterances.json', [{ start: 12, end: 14, text: '네가 눌러야지 인마!' }]);
    const answer = {
      intro: '드라마 참교육, 진지한 줄만 알았죠? 의외로 빵 터지는 장면들 모아 봤어요!',
      outro: '여러분은 어떤 장면이 제일 웃겼나요?',
      items: [
        { start: 200, end: 205, label: '변기 팩폭', punch: 3, sticker: '팩폭', quip: '말로 이기는 게 진짜죠.' },
        { start: 10, end: 15, label: '엘리베이터', punch: 2, sticker: 'ㅋㅋㅋ', quip: '버튼도 참교육이에요.' },
        { start: 400, end: 406, label: '그럴 땐 튀어', punch: 4, sticker: '현실 조언', quip: '' },
      ],
    };
    const create = vi.fn(async (_args: any) => ({ output_text: JSON.stringify(answer), usage: { input_tokens: 10, output_tokens: 10 } }));
    const t = await analyzeFun(p.id, { client: { responses: { create } } });
    expect(t.category).toBe('fun');
    expect(t.title).toEqual(['참교육', '[빵 터지는 장면 모음]']);
    expect(t.fun!.items.map((x) => x.label)).toEqual(['엘리베이터', '변기 팩폭', '그럴 땐 튀어']);
    expect(t.stickers!.map((s) => s.text)).toEqual(['ㅋㅋㅋ', '팩폭', '현실 조언']);
    expect(create.mock.calls[0][0].input[0].content).toContain('웃긴 장면 모음 규칙');
  });
});
