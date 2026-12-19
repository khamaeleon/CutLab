import { beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execa } from 'execa';
import { QUICK_LAYOUT, QUICK_MUSIC, QUICK_PLANS, findQuickPlan, applyTextFixes } from '@cutlab/core';
import { buildApp } from '../src/app';
import { analyze } from '../src/ai/analyze';
import * as library from '../src/library';
import * as store from '../src/store';
import { useTempHome } from './helpers';

const EP1 = QUICK_PLANS[0];

/** 바로 만들기가 백그라운드에서 끝날 때까지 기다린다(가짜 파이프라인이라 타임라인이 없어 오류로 끝남). */
const settled = (id: string) => vi.waitFor(async () => expect(['error', 'done', 'draft']).toContain((await store.getProject(id)).status));

async function readyItem(duration: number) {
  const item = await library.createPending('archive', '제1화', {
    title: '제1화', license: 'Public Domain', sourceUrl: 'https://example.org', sourceName: '제1화',
  });
  await mkdir(library.libraryDir(item.id), { recursive: true });
  await writeFile(join(library.libraryDir(item.id), 'source.mp4'), 'test');
  await library.updateItem(item.id, { status: 'ready', file: 'source.mp4', duration });
  return item.id;
}

function multipart(fields: Record<string, string>, file?: { name: string; data: Buffer }) {
  const b = '----cutlab' + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  if (file) {
    parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="music"; filename="${file.name}"\r\nContent-Type: audio/mpeg\r\n\r\n`));
    parts.push(file.data, Buffer.from('\r\n'));
  }
  parts.push(Buffer.from(`--${b}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
}

describe('바로 만들기 규칙·편집표', () => {
  beforeEach(() => { useTempHome(); });

  it('원본 길이로 저장된 편집표를 찾는다', () => {
    expect(findQuickPlan(2959.7)?.id).toBe('ep1-highlight');
    expect(findQuickPlan(1200)).toBeUndefined();
    expect(applyTextFixes('대세 나한테 왜 / 태석아 / 목머로', EP1.textFixes)).toBe('대석이 나한테 왜 / 대석아 / 몸으로');
  });

  it('배경음악과 같은 원본이면 편집표·화면 구성을 프로젝트에 넣는다', async () => {
    const id = await readyItem(2959.67);
    const app = buildApp({ runPipeline: async () => {}, render: async () => 'output.mp4' });
    try {
      const tone = join(process.env.CUTLAB_HOME!, 'tone.mp3');
      await execa('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', tone]);
      const { readFile } = await import('node:fs/promises');
      const bad = await app.inject({ method: 'POST', url: '/api/projects/quick', ...multipart({ libraryId: id }, { name: 'a.txt', data: Buffer.from('x') }) });
      expect(bad.statusCode).toBe(400);
      const res = await app.inject({ method: 'POST', url: '/api/projects/quick', ...multipart({ libraryId: id }, { name: 'bgm.mp3', data: await readFile(tone) }) });
      expect(res.statusCode).toBe(202);
      await settled(res.json().id);
      const p = await store.getProject(res.json().id);
      expect(p.quickPlan).toBe('ep1-highlight');
      expect(p.music).toEqual({ file: 'music.mp3', name: 'bgm.mp3' });
      expect(existsSync(join(store.projectDir(p.id), 'music.mp3'))).toBe(true);
      expect(p.style?.layout).toEqual(QUICK_LAYOUT);
      // 다른 길이의 원본은 편집표 없이 AI 규칙으로
      const other = await readyItem(600);
      const res2 = await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: other } });
      await settled(res2.json().id);
      expect((await store.getProject(res2.json().id)).quickPlan).toBeUndefined();
    } finally { await app.close(); }
  });

  it('TMDB에서 고른 작품은 한국어 제목과 로고(한국어 PNG 우선)를 받아 둔다', async () => {
    const id = await readyItem(600);
    process.env.TMDB_API_READ_ACCESS_TOKEN = 'test-token';
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes('/images?')) return new Response(JSON.stringify({ logos: [
        { file_path: '/en.png', iso_639_1: 'en', aspect_ratio: 3, vote_average: 9 },
        { file_path: '/ko.svg', iso_639_1: 'ko', aspect_ratio: 2, vote_average: 9 },
        { file_path: '/ko.png', iso_639_1: 'ko', aspect_ratio: 2.5, vote_average: 5 },
      ] }), { status: 200 });
      if (url.includes('image.tmdb.org')) return new Response(Buffer.from('png-bytes'), { status: 200 });
      return new Response(JSON.stringify({ id: 7, name: '교권보호국', first_air_date: '2026-01-01', overview: '', credits: { cast: [], crew: [] } }), { status: 200 });
    });
    const app = buildApp({ runPipeline: async () => {}, render: async () => 'output.mp4', fetch: fetchMock as unknown as typeof fetch });
    try {
      const pid = (await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: id, workTitle: '교권', tmdb: { mediaType: 'tv', id: 7 } } })).json().id;
      await settled(pid);
      const p = await store.getProject(pid);
      expect(p.work.title).toBe('교권보호국');
      expect(p.workLogo).toEqual({ file: 'work-logo.png', aspect: 2.5 });
      expect(calls).toContain('https://image.tmdb.org/t/p/w500/ko.png');
      const { readFile } = await import('node:fs/promises');
      expect(await readFile(join(store.projectDir(pid), 'work-logo.png'), 'utf8')).toBe('png-bytes');
      expect(p.style?.layout?.showBottom).toBe(true);
    } finally { delete process.env.TMDB_API_READ_ACCESS_TOKEN; await app.close(); }
  });

  it('TMDB 이미지 서버가 아닌 주소는 받지 않는다', async () => {
    const { downloadTmdbImage } = await import('../src/tmdb');
    await expect(downloadTmdbImage('https://evil.example.com/a.png', join(process.env.CUTLAB_HOME!, 'x.png'), vi.fn() as unknown as typeof fetch)).rejects.toThrow('TMDB 이미지 주소가 아니에요');
  });

  it('작품 제목을 적으면 작품 제목으로 쓰고 최하단에 보이게 한다', async () => {
    const id = await readyItem(600);
    const app = buildApp({ runPipeline: async () => {}, render: async () => 'output.mp4' });
    try {
      const withTitle = (await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: id, workTitle: '  교권보호국  ' } })).json().id;
      await settled(withTitle);
      const p = await store.getProject(withTitle);
      expect(p.work.title).toBe('교권보호국');
      expect(p.style?.layout).toEqual({ ...QUICK_LAYOUT, showBottom: true });
      const none = (await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: id } })).json().id;
      await settled(none);
      expect((await store.getProject(none)).style?.layout).toEqual(QUICK_LAYOUT);
    } finally { await app.close(); }
  });

  it('음악을 올리지 않으면 ElevenLabs 키가 있을 때만 자동 배경음악으로 표시한다', async () => {
    const id = await readyItem(600);
    const app = buildApp({ runPipeline: async () => {}, render: async () => 'output.mp4' });
    try {
      const off = (await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: id } })).json().id;
      await settled(off);
      expect((await store.getProject(off)).autoMusic).toBeUndefined();
      process.env.ELEVENLABS_API_KEY = 'sk_test';
      const on = (await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: id } })).json().id;
      await settled(on);
      expect((await store.getProject(on)).autoMusic).toBe(true);
    } finally { delete process.env.ELEVENLABS_API_KEY; await app.close(); }
  });

  it('편집표로 AI 없이 훅이 맨 앞인 타임라인과 미리 만든 내레이션 음성을 만든다', async () => {
    const id = await readyItem(2959.67);
    const app = buildApp({ runPipeline: async () => {}, render: async () => 'output.mp4' });
    let pid = '';
    try {
      pid = (await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: id } })).json().id;
      await settled(pid);
    } finally { await app.close(); }
    await store.updateProject(pid, { music: { file: 'music.mp3', name: 'bgm.mp3' } });
    await store.saveJson(pid, 'preprocess.json', { duration: 2959.67, crop: [0, 106, 1920, 902], width: 1920, height: 1080, cuts: [], keyframes: [] });
    await store.saveJson(pid, 'utterances.json', [{ start: 2589.2, end: 2592.5, text: '대세 나한테 왜 이렇게까지 하는 건데 왜?' }]);
    const client = { responses: { create: vi.fn() } };
    const t = await analyze(pid, { client });
    expect(client.responses.create).not.toHaveBeenCalled();
    expect(t.title).toEqual(EP1.title);
    expect(t.musicMood).toBe('tense'); // 편집표의 배경음악 장르
    expect(t.segments.map((s) => s.type === 'freeze' ? s.src : s.src[0])).toEqual(EP1.segments.map((s) => s.src[0]));
    expect(t.segments[0]).toMatchObject({ type: 'dialogue', src: [807.8, 815] });
    const narr = t.segments.filter((s) => s.type === 'narrate');
    expect(narr).toHaveLength(3);
    for (const s of narr) {
      expect(s.audio?.textHash).toMatch(/^preset-/);
      expect(existsSync(join(store.projectDir(pid), s.audio!.file))).toBe(true);
    }
    expect(t.layout).toEqual(QUICK_LAYOUT);
    expect(t.music).toEqual({ file: 'music.mp3', ...QUICK_MUSIC });
    expect((await store.loadJson<Array<{ text: string }>>(pid, 'utterances.json'))![0].text).toBe('대석이 나한테 왜 이렇게까지 하는 건데 왜?');
  });
});
