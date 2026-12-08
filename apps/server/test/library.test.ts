import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp } from '../src/app';
import * as library from '../src/library';
import { useTempHome } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

function multipart(file: { name: string; data: Buffer }) {
  const b = '----lib' + Math.random().toString(16).slice(2);
  const payload = Buffer.concat([
    Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: video/mp4\r\n\r\n`),
    file.data,
    Buffer.from(`\r\n--${b}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
}

async function waitReady(id: string) {
  for (let i = 0; i < 200; i++) {
    const it = await library.getItem(id);
    if (it.status !== 'processing' && it.status !== 'downloading') return it;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('timeout');
}

describe('library', () => {
  const app = () => buildApp({ runPipeline: async () => undefined, voice: { synthesize: async () => ({ durationMs: 1 }) }, render: async () => '' });
  beforeEach(() => useTempHome());

  it('stores an uploaded clip with a browser preview', async () => {
    const res = await app().inject({ method: 'POST', url: '/api/library', ...multipart({ name: '내 클립.mov', data: readFileSync(makeLetterboxClip(12)) }) });
    expect(res.statusCode).toBe(201);
    const item = await waitReady(res.json().id);
    expect(item.status).toBe('ready');
    expect(item.kind).toBe('upload');
    expect(item.title).toBe('내 클립');
    expect(item.duration).toBeCloseTo(12, 0);
    expect(existsSync(join(library.libraryDir(item.id), 'preview.mp4'))).toBe(true);
    const list = (await app().inject({ method: 'GET', url: '/api/library' })).json();
    expect(list.map((x: any) => x.id)).toEqual([item.id]);
  }, 120000);

  it('explains an unreadable upload', async () => {
    const res = await app().inject({ method: 'POST', url: '/api/library', ...multipart({ name: 'a.mp4', data: Buffer.from('nope') }) });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/^영상 파일을 읽지 못했어요: .+/);
  });

  it('serves the preview with range support and deletes items', async () => {
    const res = await app().inject({ method: 'POST', url: '/api/library', ...multipart({ name: 'a.mp4', data: readFileSync(makeLetterboxClip(12)) }) });
    const item = await waitReady(res.json().id);
    const part = await app().inject({ method: 'GET', url: `/api/library/${item.id}/files/preview.mp4`, headers: { range: 'bytes=0-9' } });
    expect(part.statusCode).toBe(206);
    expect(part.rawPayload.length).toBe(10);
    expect((await app().inject({ method: 'DELETE', url: `/api/library/${item.id}` })).statusCode).toBe(200);
    expect(existsSync(library.libraryDir(item.id))).toBe(false);
  }, 120000);
});
