import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { isAllowedLicense, licenseLabel } from '../src/pd/licenses';
import { pickArchiveFile, searchArchive } from '../src/pd/archive';
import { searchCommons } from '../src/pd/commons';
import { toEnglishQuery } from '../src/pd/translate';
import { startImport } from '../src/pd/importer';
import * as library from '../src/library';
import { useTempHome } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

describe('licenses', () => {
  it('allows public domain, CC0, CC BY and CC BY-SA only', () => {
    expect(isAllowedLicense('http://creativecommons.org/licenses/publicdomain/')).toBe(true);
    expect(isAllowedLicense('http://creativecommons.org/publicdomain/mark/1.0/')).toBe(true);
    expect(isAllowedLicense('https://creativecommons.org/publicdomain/zero/1.0/')).toBe(true);
    expect(isAllowedLicense('https://creativecommons.org/licenses/by-sa/4.0/')).toBe(true);
    expect(isAllowedLicense('Public domain')).toBe(true);
    expect(isAllowedLicense('CC BY 3.0')).toBe(true);
    expect(isAllowedLicense('https://creativecommons.org/licenses/by-nc/4.0/')).toBe(false);
    expect(isAllowedLicense('CC BY-ND 2.0')).toBe(false);
    expect(isAllowedLicense('')).toBe(false);
    expect(isAllowedLicense(undefined)).toBe(false);
  });
  it('labels licenses for the description', () => {
    expect(licenseLabel('http://creativecommons.org/publicdomain/mark/1.0/')).toBe('Public Domain');
    expect(licenseLabel('https://creativecommons.org/licenses/by-sa/4.0/')).toBe('CC BY-SA 4.0');
  });
});

describe('archive', () => {
  it('returns only allowed licenses with source links', async () => {
    const fetchImpl = async () =>
      json({
        response: {
          docs: [
            { identifier: 'chaplin1', title: 'Chaplin Fest', year: 1938, licenseurl: 'http://creativecommons.org/licenses/publicdomain/' },
            { identifier: 'nc1', title: 'NC film', licenseurl: 'https://creativecommons.org/licenses/by-nc/4.0/' },
            { identifier: 'none', title: 'No license' },
          ],
        },
      });
    const r = await searchArchive('chaplin', fetchImpl as typeof fetch);
    expect(r.map((x) => x.id)).toEqual(['chaplin1']);
    expect(r[0]).toMatchObject({ source: 'archive', year: '1938', license: 'Public Domain', sourceUrl: 'https://archive.org/details/chaplin1' });
  });
  it('picks the largest h.264 file up to 720p', () => {
    const f = pickArchiveFile([
      { name: 'a.mpeg', format: 'MPEG2', height: '480', size: '9' },
      { name: 'a_512kb.mp4', format: '512Kb MPEG4', height: '240', size: '3' },
      { name: 'a.mp4', format: 'h.264', height: '480', size: '5' },
      { name: 'a_hd.mp4', format: 'h.264 HD', height: '1080', size: '20' },
    ]);
    expect(f?.name).toBe('a.mp4');
  });
});

describe('commons', () => {
  it('maps video files with allowed licenses', async () => {
    const fetchImpl = async () =>
      json({
        query: {
          pages: {
            1: { title: 'File:Chaplin The Bond 1918.ogv', imageinfo: [{ url: 'https://u/x.ogv', descriptionurl: 'https://c/File:x', duration: 60.1, extmetadata: { LicenseShortName: { value: 'Public domain' }, ObjectName: { value: 'Charlie Chaplin, The Bond, 1918' }, Artist: { value: '<a href="#">Charlie Chaplin</a>' }, DateTimeOriginal: { value: '1918' } } }] },
            2: { title: 'File:nc.webm', imageinfo: [{ url: 'https://u/nc.webm', extmetadata: { LicenseShortName: { value: 'CC BY-NC 2.0' } } }] },
          },
        },
      });
    const r = await searchCommons('chaplin', fetchImpl as typeof fetch);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ source: 'commons', title: 'Charlie Chaplin, The Bond, 1918', creator: 'Charlie Chaplin', year: '1918', duration: 60.1 });
  });
});

describe('toEnglishQuery', () => {
  it('translates Korean queries once and leaves English alone', async () => {
    let calls = 0;
    const client = { responses: { create: async () => (calls++, { output_text: ' charlie chaplin \n' }) } };
    expect(await toEnglishQuery('찰리 채플린', client)).toBe('charlie chaplin');
    expect(await toEnglishQuery('sherlock holmes', client)).toBe('sherlock holmes');
    expect(calls).toBe(1);
  });
});

describe('startImport', () => {
  beforeEach(() => useTempHome());
  const waitDone = async (id: string) => {
    for (let i = 0; i < 300; i++) {
      const it = await library.getItem(id);
      if (it.status === 'ready' || it.status === 'error') return it;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('timeout');
  };

  it('downloads an archive film into the library with attribution', async () => {
    const bytes = readFileSync(makeLetterboxClip(12));
    const fetchImpl = async (url: string) => {
      if (url.includes('/metadata/')) {
        return json({
          metadata: { title: 'Chaplin Fest', creator: 'Charlie Chaplin', date: '1938', licenseurl: 'http://creativecommons.org/licenses/publicdomain/' },
          files: [{ name: 'chaplin.mp4', format: 'h.264', height: '480', size: String(bytes.length) }],
        });
      }
      return new Response(bytes, { status: 200, headers: { 'content-length': String(bytes.length) } });
    };
    const item = await startImport('archive', 'chaplin1', { fetch: fetchImpl as typeof fetch });
    expect(item.status).toBe('downloading');
    const done = await waitDone(item.id);
    expect(done.status).toBe('ready');
    expect(done.duration).toBeCloseTo(12, 0);
    expect(done.attribution).toMatchObject({ title: 'Chaplin Fest', creator: 'Charlie Chaplin', year: '1938', license: 'Public Domain', sourceName: 'Internet Archive', sourceUrl: 'https://archive.org/details/chaplin1' });
  }, 120000);

  it('marks the item as error when the download fails', async () => {
    const fetchImpl = async (url: string) => {
      if (url.includes('/metadata/')) {
        return json({ metadata: { title: 'X', licenseurl: 'http://creativecommons.org/licenses/publicdomain/' }, files: [{ name: 'x.mp4', format: 'h.264', height: '480', size: '10' }] });
      }
      throw new Error('socket hang up');
    };
    const item = await startImport('archive', 'x', { fetch: fetchImpl as typeof fetch });
    const done = await waitDone(item.id);
    expect(done.status).toBe('error');
    expect(done.error).toContain('socket hang up');
  });

  it('refuses items whose license is not allowed', async () => {
    const fetchImpl = async () => json({ metadata: { title: 'NC', licenseurl: 'https://creativecommons.org/licenses/by-nc/4.0/' }, files: [] });
    await expect(startImport('archive', 'nc', { fetch: fetchImpl as typeof fetch })).rejects.toThrow('라이선스');
  });
});

describe('PD routes', () => {
  beforeEach(() => useTempHome());
  it('searches with an English query and returns results', async () => {
    const { buildApp } = await import('../src/app');
    const seen: string[] = [];
    const app = buildApp({
      runPipeline: async () => undefined,
      voice: { synthesize: async () => ({ durationMs: 1 }) },
      render: async () => '',
      translate: async (q) => (q === '채플린' ? 'chaplin' : q),
      fetch: (async (url: string) => {
        seen.push(url);
        return json({ response: { docs: [{ identifier: 'c1', title: 'C', licenseurl: 'http://creativecommons.org/licenses/publicdomain/' }] } });
      }) as typeof fetch,
    });
    const res = await app.inject({ method: 'GET', url: `/api/pd/search?source=archive&q=${encodeURIComponent('채플린')}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().englishQuery).toBe('chaplin');
    expect(res.json().results.map((r: any) => r.id)).toEqual(['c1']);
    expect(decodeURIComponent(seen[0])).toContain('(chaplin)');
  });
  it('rejects an unknown source', async () => {
    const { buildApp } = await import('../src/app');
    const app = buildApp({ runPipeline: async () => undefined, voice: { synthesize: async () => ({ durationMs: 1 }) }, render: async () => '' });
    expect((await app.inject({ method: 'GET', url: '/api/pd/search?source=x&q=a' })).statusCode).toBe(400);
  });
});
