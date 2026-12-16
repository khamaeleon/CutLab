import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import * as store from '../src/store';
import * as library from '../src/library';
import { AI_DISCLOSURE, buildDescription } from '../src/ai/metadata';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

function multipart(fields: Record<string, string>, file?: { name: string; data: Buffer }) {
  const boundary = '----cutlab' + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  if (file) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: video/mp4\r\n\r\n`));
    parts.push(file.data, Buffer.from('\r\n'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

const tl = (): Timeline => ({
  version: 2,
  format: 'movie-message',
  title: ['a', 'b'],
  workTitle: '테스트 작품',
  source: { width: 1920, height: 770, duration: 60, crop: [0, 154, 1920, 770] },
  segments: [
    { id: 's1', type: 'narrate', src: [0, 20], narration: '하나', caption: 'auto', audio: { file: 'a.mp3', durationMs: 10000, textHash: 'x' } },
    { id: 's2', type: 'dialogue', src: [20, 40] },
  ],
  confirmed: false,
  overrides: [],
});

describe('REST API', () => {
  let rendered: string[] = [];
  const app = () =>
    buildApp({
      runPipeline: async () => undefined,
      voice: { synthesize: async (_t, o) => (writeFileSync(o.outFile, 'x'), { durationMs: 1000 }) },
      render: async (id, o) => (rendered.push(o?.clean ? `${id}:clean` : id), 'output.mp4'),
    });
  let id = '';
  beforeEach(async () => {
    useTempHome();
    rendered = [];
    const src = join(tmpdir(), 'c.mov');
    writeFileSync(src, 'x');
    id = (await store.createProject({ file: src, prompt: 'x', work })).id;
    await store.saveTimeline(id, tl());
    await store.updateProject(id, { status: 'draft' });
  });

  const post = (a: ReturnType<typeof app>, body: object) => a.inject({ method: 'POST', url: '/api/projects', payload: body as Record<string, unknown> });
  const libItem = async (seconds: number, title?: string) => {
    const it = await library.addUpload(makeLetterboxClip(seconds, `${seconds}.mp4`), `${title ?? 'clip'}.mp4`);
    return it.id;
  };

  it('rejects selections shorter than 10s', async () => {
    const lib = await libItem(12);
    const res = await post(app(), { clips: [{ libraryId: lib, start: 0, end: 5 }], work, targetSec: 60 });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe('선택한 구간이 너무 짧아요. 10초 이상 골라 주세요');
  });

  it('requires a work title', async () => {
    const lib = await libItem(50);
    const res = await post(app(), { clips: [{ libraryId: lib, start: 0, end: 50 }], work: { title: '' }, targetSec: 60 });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe('작품명을 입력해 주세요');
  });

  it('tells the user to install ffmpeg when ffprobe is missing', async () => {
    const b = '----x';
    const payload = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.mp4"\r\nContent-Type: video/mp4\r\n\r\n`),
      readFileSync(makeLetterboxClip(12)),
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    const path = process.env.PATH;
    process.env.PATH = '/nonexistent';
    try {
      const res = await app().inject({ method: 'POST', url: '/api/library', payload, headers: { 'content-type': `multipart/form-data; boundary=${b}` } });
      expect(res.statusCode).toBe(500);
      expect(res.json().message).toContain('brew install ffmpeg');
    } finally {
      process.env.PATH = path;
    }
  });

  it('creates a project from clip ranges with target, style and sources', async () => {
    const lib = await libItem(50, 'Chaplin');
    await library.updateItem(lib, { attribution: { title: 'Chaplin Fest', license: 'Public Domain', sourceUrl: 'https://archive.org/details/c', sourceName: 'Internet Archive' } });
    const res = await post(app(), {
      clips: [{ libraryId: lib, start: 0, end: 50 }], work, targetSec: 60, prompt: '',
      style: { perspective: 'critique', narrationShare: 0.5, voice: 'coral', emotion: 'warm' },
    });
    expect(res.statusCode).toBe(201);
    const p = res.json();
    expect(p.status).toBe('uploaded');
    expect(p.targetSec).toBe(60);
    expect(p.prompt).toBe('');
    expect(p.style).toEqual({ perspective: 'critique', narrationShare: 0.5, voice: 'coral', emotion: 'warm' });
    expect(p.sources.map((x: any) => x.title)).toEqual(['Chaplin Fest']);
  });

  it('rejects an unknown voice', async () => {
    const lib = await libItem(50);
    const res = await post(app(), { clips: [{ libraryId: lib, start: 0, end: 50 }], work, targetSec: 60, style: { perspective: 'auto', narrationShare: 'auto', voice: 'robot', emotion: 'auto' } });
    expect(res.statusCode).toBe(400);
  });

  it('rejects a selection much shorter than the target', async () => {
    const lib = await libItem(50);
    const res = await post(app(), { clips: [{ libraryId: lib, start: 0, end: 50 }], work, targetSec: 120 });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe('선택한 구간(50초)이 목표 길이(2분)보다 너무 짧아요. 96초 이상 고르거나 더 짧은 길이를 골라 주세요');
  });

  it('returns guardrail issues with the project', async () => {
    const res = await app().inject({ method: 'GET', url: `/api/projects/${id}` });
    const rules = res.json().issues.map((i: any) => i.rule);
    expect(rules).toContain('narration-coverage');
    expect(rules).toContain('raw-audio-run');
  });

  it('includes utterances and recent formats for the editor', async () => {
    await store.saveJson(id, 'utterances.json', [{ start: 1, end: 2, text: '대사' }]);
    const res = (await app().inject({ method: 'GET', url: `/api/projects/${id}` })).json();
    expect(res.utterances).toEqual([{ start: 1, end: 2, text: '대사' }]);
    expect(res.recentFormats).toEqual([]);
  });

  it('refuses timeline changes while the pipeline is busy', async () => {
    await store.updateProject(id, { status: 'voicing' });
    const a = app();
    expect((await a.inject({ method: 'PUT', url: `/api/projects/${id}/timeline`, payload: tl() })).statusCode).toBe(409);
    expect((await a.inject({ method: 'POST', url: `/api/projects/${id}/confirm` })).statusCode).toBe(409);
    expect((await a.inject({ method: 'POST', url: `/api/projects/${id}/override`, payload: { rule: 'length' } })).statusCode).toBe(409);
  });

  it('unconfirms on timeline edit', async () => {
    const a = app();
    await a.inject({ method: 'POST', url: `/api/projects/${id}/confirm` });
    const res = await a.inject({ method: 'PUT', url: `/api/projects/${id}/timeline`, payload: { ...tl(), confirmed: true } });
    expect(res.json().timeline.confirmed).toBe(false);
  });

  it('refuses to render unconfirmed or blocked timelines and renders after overrides', async () => {
    const a = app();
    expect((await a.inject({ method: 'POST', url: `/api/projects/${id}/render` })).statusCode).toBe(409);
    await a.inject({ method: 'POST', url: `/api/projects/${id}/confirm` });
    expect((await a.inject({ method: 'POST', url: `/api/projects/${id}/render` })).statusCode).toBe(409);
    for (const rule of ['narration-coverage', 'raw-audio-run']) {
      await a.inject({ method: 'POST', url: `/api/projects/${id}/override`, payload: { rule } });
    }
    const res = await a.inject({ method: 'POST', url: `/api/projects/${id}/render` });
    expect(res.statusCode).toBe(202);
    await new Promise((r) => setTimeout(r, 20));
    expect(rendered).toEqual([id]);
  });

  it('makes a CapCut export (clean video + SRT) only after the video is done', async () => {
    const a = app();
    const url = `/api/projects/${id}/export-capcut`;
    expect((await a.inject({ method: 'POST', url })).statusCode).toBe(409);
    writeFileSync(join(store.projectDir(id), 'output.mp4'), 'x');
    await store.updateProject(id, { status: 'done' });
    expect((await a.inject({ method: 'GET', url: `/api/projects/${id}` })).json().hasCapcut).toBe(false);
    expect((await a.inject({ method: 'POST', url })).statusCode).toBe(202);
    await new Promise((r) => setTimeout(r, 20));
    expect(rendered).toEqual([`${id}:clean`]);
    writeFileSync(join(store.projectDir(id), 'output-clean.mp4'), 'x');
    writeFileSync(join(store.projectDir(id), 'subtitles.srt'), 'x');
    expect((await a.inject({ method: 'GET', url: `/api/projects/${id}` })).json().hasCapcut).toBe(true);
  });

  it('serves project files with range support', async () => {
    writeFileSync(join(store.projectDir(id), 'proxy.mp4'), '0123456789');
    const res = await app().inject({ method: 'GET', url: `/api/projects/${id}/files/proxy.mp4`, headers: { range: 'bytes=2-5' } });
    expect(res.statusCode).toBe(206);
    expect(res.body).toBe('2345');
  });

  it('does not serve files outside the project', async () => {
    const res = await app().inject({ method: 'GET', url: `/api/projects/${id}/files/..%2F..%2Fsecret` });
    expect(res.statusCode).toBe(404);
  });
});

describe('style and voices', () => {
  let id = '';
  let calls = 0;
  const app = () =>
    buildApp({
      runPipeline: async () => undefined,
      voice: { synthesize: async (_t, o) => (calls++, writeFileSync(o.outFile, 'x'), { durationMs: 1000 }) },
      render: async () => '',
    });
  beforeEach(async () => {
    useTempHome();
    calls = 0;
    const src = join(tmpdir(), 'c.mov');
    writeFileSync(src, 'x');
    id = (await store.createProject({ file: src, prompt: 'x', work })).id;
    await store.saveTimeline(id, { ...tl(), confirmed: true });
    await store.updateProject(id, { status: 'draft' });
  });

  it('saves a new voice and re-voices the narration', async () => {
    const res = await app().inject({ method: 'PUT', url: `/api/projects/${id}/style`, payload: { voice: 'coral', emotion: 'calm' } });
    expect(res.statusCode).toBe(200);
    expect((await store.getProject(id)).style).toMatchObject({ voice: 'coral', emotion: 'calm' });
    expect(res.json().timeline.confirmed).toBe(false);
    expect(calls).toBe(1);
  });

  it('resets to the default voice with voice: null', async () => {
    await store.updateProject(id, { style: { perspective: 'auto', narrationShare: 'auto', voice: 'coral', emotion: 'auto' } });
    await app().inject({ method: 'PUT', url: `/api/projects/${id}/style`, payload: { voice: null, emotion: 'auto' } });
    expect((await store.getProject(id)).style?.voice).toBeUndefined();
  });

  it('keeps per-project extras and rejects bad ones', async () => {
    const ok = await app().inject({ method: 'PUT', url: `/api/projects/${id}/style`, payload: { extras: { commentCard: false, sfx: true, fx: true } } });
    expect(ok.statusCode).toBe(200);
    expect((await store.getProject(id)).style?.extras).toEqual({ commentCard: false, sfx: true, fx: true });
    const bad = await app().inject({ method: 'PUT', url: `/api/projects/${id}/style`, payload: { extras: { commentCard: 'no' } } });
    expect(bad.statusCode).toBe(400);
  });

  it('lists voices and emotions', async () => {
    const res = (await app().inject({ method: 'GET', url: '/api/voices' })).json();
    // 성우는 ElevenLabs 줄거리 낭독 목록만 쓴다. 키가 없으면 비어 있고 안내가 붙는다.
    expect(res.voices).toEqual([]);
    expect(res.voiceNotice).toContain('ELEVENLABS_API_KEY');
    expect(res.emotions.map((e: any) => e.id)).toContain('warm');
  });

  it('caches voice samples', async () => {
    const a = app();
    const r1 = await a.inject({ method: 'GET', url: '/api/voices/nova/sample?emotion=warm' });
    const r2 = await a.inject({ method: 'GET', url: '/api/voices/nova/sample?emotion=warm' });
    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    expect(calls).toBe(1);
    expect((await a.inject({ method: 'GET', url: '/api/voices/robot/sample' })).statusCode).toBe(400);
  });
});

describe('buildDescription', () => {
  it('omits lines for missing fields in movie-message', () => {
    const d = buildDescription('movie-message', { title: '네버랜드를 찾아서', year: '2004', cast: ['조니 뎁'] }, '극작가가 소년을 만난다.');
    expect(d).toContain('네버랜드를 찾아서 (2004)');
    expect(d).toContain('출연: 조니 뎁');
    expect(d).not.toContain('감독');
    expect(d).not.toContain('시청가능플랫폼');
    expect(d).toContain('극작가가 소년을 만난다.');
  });
  it('appends public domain sources and the AI disclosure last', () => {
    const d = buildDescription('movie-message', { title: '찰리 채플린' }, '요약', [
      { title: 'Chaplin Fest', year: '1938', creator: 'Charlie Chaplin', license: 'Public Domain', sourceUrl: 'https://archive.org/details/c', sourceName: 'Internet Archive' },
    ]);
    expect(d).toContain('원본 영화: Chaplin Fest (1938) · Charlie Chaplin');
    expect(d).toContain('출처: Internet Archive · https://archive.org/details/c');
    expect(d).toContain('라이선스: Public Domain');
    expect(d.trim().split('\n').at(-1)).toBe(AI_DISCLOSURE);
  });

  it('always ends with the AI disclosure', () => {
    expect(buildDescription('story-recap', { title: 'W' }, '요약').trim().split('\n').at(-1)).toBe(AI_DISCLOSURE);
  });

  it('adds cast hashtags for story-recap', () => {
    const d = buildDescription('story-recap', { title: '메이드 인 코리아', platforms: ['디즈니+'], cast: ['현빈', '정우성'] }, '한 줄');
    expect(d.split('\n')[0]).toBe('메이드 인 코리아');
    expect(d).toContain('#현빈 #정우성');
  });
});
