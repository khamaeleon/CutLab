import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { cleanupStaleUploads } from '../src/uploads';
import { runAs, ownerUser } from '../src/context';
import { fakeVerify, friendHeaders, useTempHome } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

const OCT = { 'content-type': 'application/octet-stream' };

describe('조각 업로드', () => {
  let app: ReturnType<typeof buildApp>;
  beforeEach(() => {
    useTempHome();
    process.env.CUTLAB_USERS = 'friend@x.com';
    app = buildApp({ verifyAccessJwt: fakeVerify });
  });
  afterEach(() => { delete process.env.CUTLAB_USERS; });

  const start = async (name: string, size: number, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url: '/api/uploads', headers, payload: { name, size } });
  const put = (id: string, offset: number, data: Buffer, headers: Record<string, string> = {}) =>
    app.inject({ method: 'PUT', url: `/api/uploads/${id}?offset=${offset}`, headers: { ...OCT, ...headers }, payload: data });

  it('assembles chunks into a library item', async () => {
    const bytes = readFileSync(makeLetterboxClip(2));
    const { uploadId } = (await start('a.mp4', bytes.length)).json();
    const n = Math.ceil(bytes.length / 3);
    let last = 0;
    for (let o = 0; o < bytes.length; o += n) last = (await put(uploadId, o, bytes.subarray(o, o + n))).json().received;
    expect(last).toBe(bytes.length);
    const done = await app.inject({ method: 'POST', url: `/api/uploads/${uploadId}/complete` });
    expect(done.statusCode).toBe(201);
    expect(done.json().id).toBeTruthy();
    expect(readdirSync(join(loadConfig().home, 'uploads'))).toEqual([]);
  });
  it('re-sending the same chunk is harmless', async () => {
    const bytes = readFileSync(makeLetterboxClip(2));
    const { uploadId } = (await start('a.mp4', bytes.length)).json();
    const half = Math.floor(bytes.length / 2);
    await put(uploadId, 0, bytes.subarray(0, half));
    await put(uploadId, 0, bytes.subarray(0, half));
    await put(uploadId, half, bytes.subarray(half));
    const part = join(loadConfig().home, 'uploads', `${uploadId}.part`);
    expect(readFileSync(part).equals(bytes)).toBe(true);
    expect((await app.inject({ method: 'POST', url: `/api/uploads/${uploadId}/complete` })).statusCode).toBe(201);
  });
  it('complete before all bytes is 400', async () => {
    const { uploadId } = (await start('a.mp4', 10)).json();
    await put(uploadId, 0, Buffer.from('12345'));
    const r = await app.inject({ method: 'POST', url: `/api/uploads/${uploadId}/complete` });
    expect(r.statusCode).toBe(400);
    expect(r.json().message).toContain('업로드가 끝나지 않았어요');
  });
  it('chunk past declared size is 400', async () => {
    const { uploadId } = (await start('a.mp4', 4)).json();
    expect((await put(uploadId, 2, Buffer.from('abcd'))).statusCode).toBe(400);
  });
  it('rejects bad start input and path-like ids', async () => {
    expect((await start('a.txt', 10)).statusCode).toBe(400);
    expect((await start('a.mp4', 0)).statusCode).toBe(400);
    expect((await start('a.mp4', 5 * 1024 ** 3)).statusCode).toBe(400);
    expect((await put('..%2F..%2Fx', 0, Buffer.from('a'))).statusCode).toBe(404);
  });
  it("another person's uploadId is 404", async () => {
    const { uploadId } = (await start('a.mp4', 4)).json();
    expect((await put(uploadId, 0, Buffer.from('abcd'), friendHeaders())).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/api/uploads/${uploadId}/complete`, headers: friendHeaders() })).statusCode).toBe(404);
  });
  it('accepts a chunk larger than the global 10 MB limit', async () => {
    const { uploadId } = (await start('a.mp4', 12 * 1024 * 1024)).json();
    expect((await put(uploadId, 0, Buffer.alloc(12 * 1024 * 1024))).statusCode).toBe(200);
  });
  it('stale parts are removed', async () => {
    const { uploadId } = (await start('a.mp4', 4)).json();
    const dir = join(loadConfig().home, 'uploads');
    const meta = join(dir, `${uploadId}.json`);
    const m = JSON.parse(readFileSync(meta, 'utf8'));
    writeFileSync(meta, JSON.stringify({ ...m, createdAt: new Date(Date.now() - 25 * 3600_000).toISOString() }));
    await cleanupStaleUploads();
    expect(existsSync(join(dir, `${uploadId}.part`))).toBe(false);
    expect(existsSync(meta)).toBe(false);
    void runAs; void ownerUser;
  });
});
