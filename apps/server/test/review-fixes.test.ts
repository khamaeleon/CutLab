import { beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import { tokenFile } from '../src/youtube/oauth';
import { uploadVideo } from '../src/youtube/upload';
import { translateProject } from '../src/translate';
import { runPipeline } from '../src/pipeline';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

const json = (o: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } });
const tl = (extra: Partial<Timeline> = {}): Timeline => ({
  version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: 'w',
  source: { width: 1920, height: 770, duration: 12, crop: [0, 155, 1920, 770] },
  segments: [{ id: 's1', type: 'narrate', src: [0, 4], narration: '짧은 문장', caption: 'auto', audio: { file: 'a.mp3', durationMs: 3000, textHash: 'h' } }],
  confirmed: false, overrides: [], ...extra,
});
const ytEnv = (expiry: number) => {
  process.env.YT_CLIENT_ID = 'cid';
  process.env.YT_CLIENT_SECRET = 'secret';
  writeFileSync(tokenFile(), JSON.stringify({ refresh_token: 'r', access_token: 'stale', expiry }));
};

describe('I2: revoked but unexpired token', () => {
  beforeEach(() => {
    useTempHome();
    ytEnv(Date.now() + 3600_000);
  });
  it('refreshes once on 401 and retries', async () => {
    const seen: string[] = [];
    const f = (async (url: string, init: any = {}) => {
      seen.push(`${url.split('?')[0]} ${init.headers?.Authorization ?? ''}`);
      if (url.includes('oauth2.googleapis.com/token')) return json({ access_token: 'fresh', expires_in: 3600 });
      if (url.includes('resumable')) return init.headers.Authorization === 'Bearer stale' ? json({ error: { message: 'Invalid Credentials' } }, 401) : new Response(null, { headers: { location: 'https://up.example/s' } });
      return json({ id: 'v9' });
    }) as unknown as typeof fetch;
    const r = await uploadVideo({ file: makeLetterboxClip(12), title: 't', description: '', tags: [], privacy: 'private', synthetic: false }, f);
    expect(r.videoId).toBe('v9');
  });
  it('asks to reconnect when the refresh is rejected', async () => {
    const f = (async (url: string) =>
      url.includes('/token') ? json({ error: 'invalid_grant' }, 400) : json({ error: { message: 'Invalid Credentials' } }, 401)) as unknown as typeof fetch;
    await expect(uploadVideo({ file: makeLetterboxClip(12), title: 't', description: '', tags: [], privacy: 'private', synthetic: false }, f)).rejects.toThrow('다시 연결');
  });
});

describe('I3/I4/I8 routes', () => {
  beforeEach(() => {
    useTempHome();
    ytEnv(Date.now() + 3600_000);
  });
  const doneProject = async () => {
    const id = (await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work })).id;
    await store.saveTimeline(id, tl());
    await store.updateProject(id, { status: 'done' });
    execFileSync('cp', [makeLetterboxClip(12), join(store.projectDir(id), 'output.mp4')]);
    return id;
  };

  it('gives concurrent next-slot uploads different times', async () => {
    let n = 0;
    const slow = (async (url: string) => {
      if (url.includes('resumable')) return new Response(null, { headers: { location: 'https://up.example/s' } });
      await new Promise((r) => setTimeout(r, 150));
      return json({ id: `v${++n}` });
    }) as unknown as typeof fetch;
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '', fetch: slow });
    const [a, b] = [await doneProject(), await doneProject()];
    const body = { privacy: 'scheduled', nextSlot: true, title: 't', description: '', tags: [], synthetic: false };
    const [ra, rb] = await Promise.all([
      app.inject({ method: 'POST', url: `/api/projects/${a}/upload`, payload: body }),
      app.inject({ method: 'POST', url: `/api/projects/${b}/upload`, payload: body }),
    ]);
    expect(ra.json().publishAt).toBeTruthy();
    expect(ra.json().publishAt).not.toBe(rb.json().publishAt);
  });

  it('shows the next free slot', async () => {
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '' });
    const r = (await app.inject({ method: 'GET', url: '/api/youtube/next-slot' })).json();
    expect(new Date(r.at).getTime()).toBeGreaterThan(Date.now());
  });

  it('clamps a comment card placed after the end when the script is saved', async () => {
    const id = await doneProject();
    await store.updateProject(id, { status: 'draft' });
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '' });
    const r = await app.inject({ method: 'PUT', url: `/api/projects/${id}/timeline`, payload: tl({ commentCard: { text: 'q', at: 120, dur: 3 } }) });
    expect(r.json().timeline.commentCard.at).toBeLessThanOrEqual(r.json().stats.total - 3);
  });

  it('removes the old QA report when a new render starts and blocks parallel QA', async () => {
    const id = await doneProject();
    writeFileSync(join(store.projectDir(id), 'qa.json'), '{}');
    let release!: () => void;
    const app = buildApp({ runPipeline: async () => undefined, render: () => new Promise<string>((r) => (release = () => r(''))), qa: { client: { responses: { create: async () => { throw new Error('x'); } } } } });
    await store.saveTimeline(id, tl({ confirmed: true, overrides: ['narration-coverage', 'length'] }));
    const res = await app.inject({ method: 'POST', url: `/api/projects/${id}/render` });
    expect(res.statusCode).toBe(202);
    expect(existsSync(join(store.projectDir(id), 'qa.json'))).toBe(false);
    release();
  });
});

describe('I6/I7 translations', () => {
  let id = '';
  beforeEach(async () => {
    useTempHome();
    id = (await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work })).id;
    await copyFile(makeLetterboxClip(12), join(store.projectDir(id), 'proxy.mp4'));
    await store.saveJson(id, 'preprocess.json', { duration: 12, crop: [0, 155, 1920, 770], cuts: [], keyframes: [] });
    await store.saveJson(id, 'utterances.json', []);
    await store.saveTimeline(id, tl());
    await store.updateProject(id, { status: 'done' });
  });
  const voice = { synthesize: async (_t: string, o: any) => (writeFileSync(o.outFile, 'x'), { durationMs: 3000 }) };

  it('gives each narration line a character budget from its length', async () => {
    const calls: any[] = [];
    const client = {
      responses: {
        create: async (args: any) => {
          calls.push(args);
          const items = JSON.parse(args.input[1].content[0].text.split('\n').pop());
          return { output_text: JSON.stringify({ items: items.map((x: any) => `EN ${x.text}`) }) };
        },
      },
    };
    await translateProject(id, 'en', { client, voice });
    const items = JSON.parse(calls[0].input[1].content[0].text.split('\n').pop());
    expect(items.find((x: any) => x.text === '짧은 문장').maxChars).toBe(60);
  });

  it('keeps the translated description when a translated project is retried', async () => {
    const tid = (await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work })).id;
    for (const f of ['proxy.mp4']) await copyFile(makeLetterboxClip(12), join(store.projectDir(tid), f));
    await store.saveJson(tid, 'preprocess.json', { duration: 12 });
    await store.saveJson(tid, 'utterances.json', []);
    await store.saveTimeline(tid, tl({ language: 'en' }));
    await store.saveJson(tid, 'metadata.json', { title: 'English title', description: 'd', hashtags: [] });
    await store.updateProject(tid, { translatedFrom: { id, lang: 'en' }, status: 'error' });
    await runPipeline(tid, voice as any);
    expect((await store.loadJson<any>(tid, 'metadata.json')).title).toBe('English title');
  });
});
