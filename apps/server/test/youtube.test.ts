import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { nextSlot } from '../src/youtube/schedule';
import { getAccessToken, tokenFile } from '../src/youtube/oauth';
import { uploadVideo } from '../src/youtube/upload';
import * as store from '../src/store';
import { fakeVerify, friendHeaders, useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

describe('nextSlot', () => {
  const slots = ['08:00', '19:00'];
  it('picks the next free slot in Seoul time', () => {
    // 2026-12-11 10:00 KST = 01:00Z
    expect(nextSlot(slots, [], new Date('2026-12-11T01:00:00Z'))).toBe('2026-12-11T10:00:00.000Z');
  });
  it('skips taken slots and slots less than 15 minutes away', () => {
    expect(nextSlot(slots, ['2026-12-11T10:00:00.000Z'], new Date('2026-12-11T01:00:00Z'))).toBe('2026-12-11T23:00:00.000Z');
    // 18:50 KST → 19:00 is too close → next day 08:00 KST
    expect(nextSlot(slots, [], new Date('2026-12-11T09:50:00Z'))).toBe('2026-12-11T23:00:00.000Z');
  });
});

type Call = { url: string; init: any };
function fakeFetch(handler: (url: string, init: any) => Response) {
  const calls: Call[] = [];
  const f = (async (url: any, init: any = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  }) as unknown as typeof fetch & { calls: Call[] };
  (f as any).calls = calls;
  return f;
}
const json = (o: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } });

describe('oauth tokens', () => {
  beforeEach(() => {
    useTempHome();
    process.env.YT_CLIENT_ID = 'cid';
    process.env.YT_CLIENT_SECRET = 'secret';
  });

  it('refreshes an expired token and keeps it private', async () => {
    writeFileSync(tokenFile(), JSON.stringify({ refresh_token: 'r1', access_token: 'old', expiry: 0 }));
    const f = fakeFetch(() => json({ access_token: 'new', expires_in: 3600 }));
    expect(await getAccessToken(f)).toBe('new');
    expect(JSON.parse(readFileSync(tokenFile(), 'utf8'))).toMatchObject({ refresh_token: 'r1', access_token: 'new' });
    expect(statSync(tokenFile()).mode & 0o077).toBe(0);
    expect(await getAccessToken(f)).toBe('new');
    expect(f.calls.length).toBe(1);
  });

  it('forgets a revoked token and asks to reconnect', async () => {
    writeFileSync(tokenFile(), JSON.stringify({ refresh_token: 'r1', access_token: 'old', expiry: 0 }));
    const f = fakeFetch(() => json({ error: 'invalid_grant' }, 400));
    await expect(getAccessToken(f)).rejects.toThrow('다시 연결');
    expect(existsSync(tokenFile())).toBe(false);
  });
});

describe('uploadVideo', () => {
  beforeEach(() => {
    useTempHome();
    process.env.YT_CLIENT_ID = 'cid';
    process.env.YT_CLIENT_SECRET = 'secret';
    writeFileSync(tokenFile(), JSON.stringify({ refresh_token: 'r', access_token: 'tok', expiry: Date.now() + 3600_000 }));
  });

  it('starts a resumable upload, sends the file and tries the thumbnail', async () => {
    const thumb = join(loadConfig().home, 't.png');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:s=1080x1920', '-frames:v', '1', thumb]);
    const f = fakeFetch((url) => {
      if (url.includes('uploadType=resumable')) return new Response(null, { status: 200, headers: { location: 'https://up.example/session1' } });
      if (url === 'https://up.example/session1') return json({ id: 'vid123' });
      if (url.includes('thumbnails/set')) return json({ error: { message: 'not verified' } }, 403);
      throw new Error(url);
    });
    const r = await uploadVideo(
      { file: makeLetterboxClip(12), thumbnail: thumb, title: '제목', description: '설명', tags: ['a'], privacy: 'private', publishAt: '2026-12-12T10:00:00.000Z', synthetic: true },
      f,
    );
    expect(r).toMatchObject({ videoId: 'vid123', url: 'https://youtube.com/shorts/vid123' });
    expect(r.thumbnailError).toContain('not verified');
    const meta = JSON.parse(f.calls[0].init.body);
    expect(meta.status).toEqual({ privacyStatus: 'private', publishAt: '2026-12-12T10:00:00.000Z', selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
    expect(meta.snippet.categoryId).toBe('24');
    expect(f.calls[0].init.headers.Authorization).toBe('Bearer tok');
    expect(f.calls[1].init.method).toBe('PUT');
  });
});

describe('upload route', () => {
  let id = '';
  beforeEach(async () => {
    useTempHome();
    process.env.YT_CLIENT_ID = 'cid';
    process.env.YT_CLIENT_SECRET = 'secret';
    writeFileSync(tokenFile(), JSON.stringify({ refresh_token: 'r', access_token: 'tok', expiry: Date.now() + 3600_000 }));
    id = (await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work })).id;
    await store.updateProject(id, { status: 'done' });
    execFileSync('cp', [makeLetterboxClip(12), join(store.projectDir(id), 'output.mp4')]);
  });
  const okFetch = () =>
    fakeFetch((url) => (url.includes('resumable') ? new Response(null, { headers: { location: 'https://up.example/s' } }) : json({ id: 'v1' })));
  const body = { privacy: 'public', title: '제목', description: '설명', tags: [], synthetic: false };

  it('uploads once, records it, and refuses a second upload', async () => {
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '', fetch: okFetch() });
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/upload`, payload: body });
    expect(r.statusCode).toBe(200);
    expect((await store.getProject(id)).upload).toMatchObject({ videoId: 'v1', privacy: 'public' });
    expect((await app.inject({ method: 'POST', url: `/api/projects/${id}/upload`, payload: body })).statusCode).toBe(409);
  });

  it('rejects a schedule in the past and bad titles', async () => {
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '', fetch: okFetch() });
    const past = await app.inject({ method: 'POST', url: `/api/projects/${id}/upload`, payload: { ...body, privacy: 'scheduled', publishAt: '2020-01-01T00:00:00Z' } });
    expect(past.statusCode).toBe(400);
    const bad = await app.inject({ method: 'POST', url: `/api/projects/${id}/upload`, payload: { ...body, title: '<태그>' } });
    expect(bad.statusCode).toBe(400);
  });

  it('fills the next free slot and does not reuse a scheduled one', async () => {
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '', fetch: okFetch() });
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/upload`, payload: { ...body, privacy: 'scheduled', nextSlot: true } });
    expect(r.statusCode).toBe(200);
    const first = (await store.getProject(id)).upload!.publishAt!;
    const id2 = (await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work })).id;
    await store.updateProject(id2, { status: 'done' });
    execFileSync('cp', [makeLetterboxClip(12), join(store.projectDir(id2), 'output.mp4')]);
    await app.inject({ method: 'POST', url: `/api/projects/${id2}/upload`, payload: { ...body, privacy: 'scheduled', nextSlot: true } });
    expect((await store.getProject(id2)).upload!.publishAt).not.toBe(first);
  });

  it('reports connection status', async () => {
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '' });
    expect((await app.inject({ method: 'GET', url: '/api/youtube/status' })).json()).toEqual({ configured: true, connected: true });
    delete process.env.YT_CLIENT_ID;
    expect((await app.inject({ method: 'GET', url: '/api/youtube/status' })).json()).toMatchObject({ configured: false });
  });
});

describe('oauth over the remote domain', () => {
  const KEYS = ['CUTLAB_USERS', 'PUBLIC_URL', 'YT_CLIENT_ID', 'YT_CLIENT_SECRET'];
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    for (const k of KEYS) saved[k] = process.env[k];
    useTempHome();
    process.env.YT_CLIENT_ID = 'cid';
    process.env.YT_CLIENT_SECRET = 'secret';
    process.env.CUTLAB_USERS = 'a@x.com,b@x.com';
    process.env.PUBLIC_URL = 'https://cutlab.example.com/';
  });
  afterEach(() => {
    for (const k of KEYS) saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]);
  });
  const stateOf = (loc: string) => new URL(loc).searchParams.get('state') as string;

  it('remote connect uses PUBLIC_URL as the redirect', async () => {
    const app = buildApp({ verifyAccessJwt: fakeVerify });
    const r = await app.inject({ url: '/api/youtube/connect', headers: friendHeaders('a@x.com') });
    expect(new URL(r.headers.location as string).searchParams.get('redirect_uri')).toBe('https://cutlab.example.com/api/youtube/callback');
  });

  it('remote connect without PUBLIC_URL is a 400', async () => {
    delete process.env.PUBLIC_URL;
    const app = buildApp({ verifyAccessJwt: fakeVerify });
    const r = await app.inject({ url: '/api/youtube/connect', headers: friendHeaders('a@x.com') });
    expect(r.statusCode).toBe(400);
    expect(r.body).toContain('PUBLIC_URL');
  });

  it('local connect keeps 127.0.0.1', async () => {
    const app = buildApp({ verifyAccessJwt: fakeVerify });
    const r = await app.inject({ url: '/api/youtube/connect' });
    expect(new URL(r.headers.location as string).searchParams.get('redirect_uri')).toBe(`http://127.0.0.1:${loadConfig().port}/api/youtube/callback`);
  });

  it('state from one person is rejected for another', async () => {
    const f = fakeFetch(() => json({ refresh_token: 'r', access_token: 'a', expires_in: 3600 }));
    const app = buildApp({ verifyAccessJwt: fakeVerify, fetch: f });
    const c = await app.inject({ url: '/api/youtube/connect', headers: friendHeaders('a@x.com') });
    const state = stateOf(c.headers.location as string);
    const r = await app.inject({ url: `/api/youtube/callback?code=c&state=${state}`, headers: friendHeaders('b@x.com') });
    expect(r.body).toContain('만료');
    expect(f.calls.length).toBe(0);
  });

  it('callback exchanges with the same redirect it started with', async () => {
    const f = fakeFetch(() => json({ refresh_token: 'r', access_token: 'a', expires_in: 3600 }));
    const app = buildApp({ verifyAccessJwt: fakeVerify, fetch: f });
    const c = await app.inject({ url: '/api/youtube/connect', headers: friendHeaders('a@x.com') });
    const state = stateOf(c.headers.location as string);
    const r = await app.inject({ url: `/api/youtube/callback?code=c&state=${state}`, headers: friendHeaders('a@x.com') });
    expect(r.body).toContain('연결됐어요');
    expect(new URLSearchParams(f.calls[0].init.body).get('redirect_uri')).toBe('https://cutlab.example.com/api/youtube/callback');
  });
});
