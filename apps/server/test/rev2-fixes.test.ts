import { beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as library from '../src/library';
import * as store from '../src/store';
import { assemble } from '../src/media/assemble';
import { probe } from '../src/media/probe';
import { pickArchiveFile } from '../src/pd/archive';
import { abortImport, startImport } from '../src/pd/importer';
import { buildApp } from '../src/app';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });
const meta = { metadata: { title: 'F', licenseurl: 'http://creativecommons.org/licenses/publicdomain/' }, files: [{ name: 'f.mp4', format: 'h.264', height: '480', size: '100' }] };
const waitFor = async (fn: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timeout');
};

describe('C1: deleting items mid-work', () => {
  beforeEach(() => useTempHome());
  it('updateItem on a deleted item is a no-op', async () => {
    const it = await library.createPending('archive', 'X', { title: 'X', license: 'Public Domain', sourceUrl: 'u', sourceName: 'Internet Archive' });
    await library.deleteItem(it.id);
    await expect(library.updateItem(it.id, { progress: 50 })).resolves.toBeNull();
  });
  it('aborts a running download when the item is deleted', async () => {
    let aborted = false;
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      if (url.includes('/metadata/')) return json(meta);
      init?.signal?.addEventListener('abort', () => (aborted = true));
      const stream = new ReadableStream({
        pull: async (c) => {
          await new Promise((r) => setTimeout(r, 50));
          if (init?.signal?.aborted) return c.error(new Error('aborted'));
          c.enqueue(new Uint8Array(10));
        },
      });
      return new Response(stream, { headers: { 'content-length': '100000' } });
    }) as typeof fetch;
    const it = await startImport('archive', 'f', { fetch: fetchImpl });
    await new Promise((r) => setTimeout(r, 200));
    abortImport(it.id);
    await library.deleteItem(it.id);
    await waitFor(async () => aborted);
    await new Promise((r) => setTimeout(r, 300));
    expect(existsSync(library.libraryDir(it.id))).toBe(false);
  });
});

describe('I2: audio shorter than video', () => {
  beforeEach(() => useTempHome());
  it('keeps the full requested range', async () => {
    const f = join(tmpdir(), 'cutlab-shortaudio.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=12', '-f', 'lavfi', '-i', 'sine=duration=4', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f]);
    const a = await library.addUpload(f, 'a.mp4');
    const p = await store.createProject({ clips: [{ libraryId: a.id, start: 2, end: 11 }, { libraryId: a.id, start: 6, end: 12 }], prompt: '', work, targetSec: 60 });
    const out = await assemble(p.id);
    expect((await probe(out)).duration).toBeGreaterThan(14.5);
  }, 120000);
});

describe('I4: recovering library items after restart', () => {
  beforeEach(() => useTempHome());
  it('marks interrupted downloads as errors and re-finalizes processed files', async () => {
    const d = await library.createPending('archive', 'D', { title: 'D', license: 'Public Domain', sourceUrl: 'u', sourceName: 'Internet Archive' });
    writeFileSync(join(library.libraryDir(d.id), 'download.mp4'), 'partial');
    const p = await library.createPending('archive', 'P', { title: 'P', license: 'Public Domain', sourceUrl: 'u', sourceName: 'Internet Archive' });
    writeFileSync(join(library.libraryDir(p.id), 'source.mp4'), readFileSync(makeLetterboxClip(12)));
    await library.updateItem(p.id, { status: 'processing', file: 'source.mp4' });
    await library.recoverLibrary();
    const dd = await library.getItem(d.id);
    expect(dd.status).toBe('error');
    expect(dd.error).toBe('가져오기가 중단됐어요. 다시 받기를 눌러 주세요');
    expect(existsSync(join(library.libraryDir(d.id), 'download.mp4'))).toBe(false);
    await waitFor(async () => (await library.getItem(p.id)).status === 'ready', 60000);
  }, 90000);
});

describe('I5: downloads', () => {
  beforeEach(() => useTempHome());
  it('prefers h.264 derivatives and ignores files without height or over 1.5GB', () => {
    expect(
      pickArchiveFile([
        { name: 'orig.mp4', format: 'MPEG4', size: String(4e9) },
        { name: 'big.mp4', format: 'h.264', height: '720', size: String(2e9) },
        { name: 'ok.mp4', format: 'h.264', height: '480', size: String(5e8) },
      ])?.name,
    ).toBe('ok.mp4');
  });
  it('gives up on a stalled download', async () => {
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      if (url.includes('/metadata/')) return json(meta);
      const stream = new ReadableStream({ pull: () => new Promise((_r, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted')))) });
      return new Response(stream, { headers: { 'content-length': '100' } });
    }) as typeof fetch;
    const it = await startImport('archive', 'f', { fetch: fetchImpl, stallMs: 300 });
    await waitFor(async () => (await library.getItem(it.id)).status === 'error');
    expect((await library.getItem(it.id)).error).toContain('응답이 없어');
  });
  it('re-imports a failed item', async () => {
    const bytes = readFileSync(makeLetterboxClip(12));
    let fail = true;
    const fetchImpl = (async (url: string) => {
      if (url.includes('/metadata/')) return json(meta);
      if (fail) throw new Error('boom');
      return new Response(bytes, { headers: { 'content-length': String(bytes.length) } });
    }) as typeof fetch;
    const app = buildApp({ runPipeline: async () => undefined, voice: { synthesize: async () => ({ durationMs: 1 }) }, render: async () => '', fetch: fetchImpl });
    const first = await startImport('archive', 'f', { fetch: fetchImpl });
    await waitFor(async () => (await library.getItem(first.id)).status === 'error');
    fail = false;
    const res = await app.inject({ method: 'POST', url: `/api/library/${first.id}/reimport` });
    expect(res.statusCode).toBe(202);
    const second = res.json();
    expect(existsSync(library.libraryDir(first.id))).toBe(false);
    await waitFor(async () => (await library.getItem(second.id)).status === 'ready', 60000);
  }, 90000);
});
