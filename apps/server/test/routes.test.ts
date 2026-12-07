import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import * as store from '../src/store';
import { buildDescription } from '../src/ai/metadata';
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
      render: async (id) => (rendered.push(id), 'output.mp4'),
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

  it('rejects clips shorter than 10s', async () => {
    const short = makeLetterboxClip(5, 'short.mp4');
    const m = multipart({ prompt: '해설', work: JSON.stringify(work) }, { name: 'a.mp4', data: readFileSync(short) });
    const res = await app().inject({ method: 'POST', url: '/api/projects', ...m });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe('10초 이상 클립을 올려 주세요');
  });

  it('requires a work title', async () => {
    const m = multipart({ prompt: '해설', work: JSON.stringify({ title: '' }) }, { name: 'a.mp4', data: Buffer.from('x') });
    const res = await app().inject({ method: 'POST', url: '/api/projects', ...m });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe('작품명을 입력해 주세요');
  });

  it('explains why an unreadable video failed', async () => {
    const m = multipart({ prompt: '해설', work: JSON.stringify(work) }, { name: 'a.mov', data: Buffer.from('not a video') });
    const res = await app().inject({ method: 'POST', url: '/api/projects', ...m });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/^영상 파일을 읽지 못했어요: .+/);
  });

  it('tells the user to install ffmpeg when ffprobe is missing', async () => {
    const clip = makeLetterboxClip(12);
    const m = multipart({ prompt: '해설', work: JSON.stringify(work) }, { name: 'a.mp4', data: readFileSync(clip) });
    const path = process.env.PATH;
    process.env.PATH = '/nonexistent';
    try {
      const res = await app().inject({ method: 'POST', url: '/api/projects', ...m });
      expect(res.statusCode).toBe(500);
      expect(res.json().message).toContain('brew install ffmpeg');
    } finally {
      process.env.PATH = path;
    }
  });

  it('creates a project with the chosen target length', async () => {
    const clip = makeLetterboxClip(50, 'long.mp4');
    const m = multipart({ prompt: '해설', targetSec: '60', work: JSON.stringify(work) }, { name: 'a.mp4', data: readFileSync(clip) });
    const res = await app().inject({ method: 'POST', url: '/api/projects', ...m });
    expect(res.statusCode).toBe(201);
    expect(res.json().status).toBe('uploaded');
    expect(res.json().targetSec).toBe(60);
  });

  it('accepts an upload without a prompt', async () => {
    const clip = makeLetterboxClip(50, 'long.mp4');
    const m = multipart({ prompt: '', targetSec: '60', work: JSON.stringify(work) }, { name: 'a.mp4', data: readFileSync(clip) });
    const res = await app().inject({ method: 'POST', url: '/api/projects', ...m });
    expect(res.statusCode).toBe(201);
    expect(res.json().prompt).toBe('');
  });

  it('rejects a clip much shorter than the target', async () => {
    const clip = makeLetterboxClip(50, 'long.mp4');
    const m = multipart({ prompt: '해설', targetSec: '120', work: JSON.stringify(work) }, { name: 'a.mp4', data: readFileSync(clip) });
    const res = await app().inject({ method: 'POST', url: '/api/projects', ...m });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toBe('클립(50초)이 목표 길이(2분)보다 너무 짧아요. 96초 이상 녹화하거나 더 짧은 길이를 골라 주세요');
  });

  it('regenerates the draft at a new target length', async () => {
    const runs: string[] = [];
    const a = buildApp({ runPipeline: async (pid) => void runs.push(pid), voice: { synthesize: async () => ({ durationMs: 1 }) }, render: async () => '' });
    await store.updateProject(id, { status: 'draft' });
    const res = await a.inject({ method: 'POST', url: `/api/projects/${id}/regenerate`, payload: { targetSec: 120 } });
    expect(res.statusCode).toBe(202);
    expect((await store.getProject(id)).targetSec).toBe(120);
    expect(await store.loadTimeline(id)).toBeNull();
    expect(runs).toEqual([id]);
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

describe('buildDescription', () => {
  it('omits lines for missing fields in movie-message', () => {
    const d = buildDescription('movie-message', { title: '네버랜드를 찾아서', year: '2004', cast: ['조니 뎁'] }, '극작가가 소년을 만난다.');
    expect(d).toContain('네버랜드를 찾아서 (2004)');
    expect(d).toContain('출연: 조니 뎁');
    expect(d).not.toContain('감독');
    expect(d).not.toContain('시청가능플랫폼');
    expect(d).toContain('극작가가 소년을 만난다.');
  });
  it('adds cast hashtags for story-recap', () => {
    const d = buildDescription('story-recap', { title: '메이드 인 코리아', platforms: ['디즈니+'], cast: ['현빈', '정우성'] }, '한 줄');
    expect(d.split('\n')[0]).toBe('메이드 인 코리아');
    expect(d).toContain('#현빈 #정우성');
  });
});
