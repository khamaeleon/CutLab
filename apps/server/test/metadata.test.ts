import { beforeEach, describe, expect, it } from 'vitest';
import type { Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import { cleanHashtags, generateMetadata } from '../src/ai/metadata';
import * as store from '../src/store';
import { useTempHome } from './helpers';

const timeline = (): Timeline => ({
  version: 2, editingPreset: 'reference-story', format: 'story-recap', title: ['어른이 애들을 무서워하면', '[세상은 망한다]'], workTitle: '참교육',
  source: { width: 1920, height: 1080, duration: 600, crop: [0, 0, 1920, 1080] },
  segments: [
    { id: 's1', type: 'dialogue', src: [10, 20] },
    { id: 's2', type: 'narrate', src: [30, 40], narration: '그곳에 교권보호국이 나타났습니다.', caption: 'auto' },
  ],
  confirmed: false, overrides: [],
});

async function project() {
  const p = await store.createProject({ file: undefined as never, clips: [], prompt: '', work: { title: '참교육' }, editingPreset: 'reference-story' });
  await store.saveTimeline(p.id, timeline());
  await store.saveJson(p.id, 'utterances.json', [{ start: 11, end: 14, text: '어른이 애들을 무서워하면요' }]);
  return p.id;
}

describe('업로드 정보 추천', () => {
  beforeEach(() => { useTempHome(); });

  it('해시태그는 작품명을 앞에, 쇼츠 태그를 끝에 두고 #·띄어쓰기·중복을 정리한다', () => {
    expect(cleanHashtags(['#학교 폭력', '교권보호국', '참교육', 'shorts', '드라마!'], '참교육')).toEqual(['참교육', '학교폭력', '교권보호국', '드라마', '쇼츠', 'Shorts']);
    expect(cleanHashtags(Array.from({ length: 20 }, (_, i) => `태그${i}`), '작품')).toHaveLength(10);
  });

  it('쇼츠 제목 후보(첫째는 영상 제목)와 설명·해시태그를 만들고, 대사도 재료로 넘긴다', async () => {
    const id = await project();
    const calls: any[] = [];
    const client = { responses: { create: async (args: any) => {
      calls.push(args);
      return { output_text: JSON.stringify({ titles: ['교권보호국이 떴다 [참교육]', '어른이 무서워하면 생기는 일'], summary: '학교에 교권보호국이 나타난다.', hashtags: ['교권보호국', '학교폭력'] }), usage: { input_tokens: 10, output_tokens: 10 } };
    } } };
    const m = await generateMetadata(id, { client });
    expect(m.titleOptions).toEqual(['어른이 애들을 무서워하면 세상은 망한다', '교권보호국이 떴다 참교육', '어른이 무서워하면 생기는 일']);
    expect(m.hashtags).toEqual(['참교육', '교권보호국', '학교폭력', '쇼츠', 'Shorts']);
    expect(m.description).toContain('학교에 교권보호국이 나타난다.');
    const prompt = calls[0].input[0].content as string;
    expect(prompt).toContain('대사: 어른이 애들을 무서워하면요');
    expect(prompt).toContain('40자 이내');
    expect(await store.loadJson(id, 'metadata.json')).toEqual(m);
  });

  it('다시 추천받는 경로', async () => {
    const id = await project();
    const app = buildApp({ metadata: async () => ({ title: 'a', titleOptions: ['a', 'b'], description: 'd', hashtags: ['x'] }) });
    try {
      const res = await app.inject({ method: 'POST', url: `/api/projects/${id}/metadata` });
      expect(res.statusCode).toBe(200);
      expect(res.json().titleOptions).toEqual(['a', 'b']);
      const empty = await store.createProject({ file: undefined as never, clips: [], prompt: '', work: { title: '빈' } });
      expect((await app.inject({ method: 'POST', url: `/api/projects/${empty.id}/metadata` })).statusCode).toBe(409);
    } finally { await app.close(); }
  });
});
