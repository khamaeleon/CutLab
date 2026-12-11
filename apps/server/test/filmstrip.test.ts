import { beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { buildApp } from '../src/app';
import * as library from '../src/library';
import { useTempHome } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

describe('filmstrip', () => {
  beforeEach(() => useTempHome());
  it('makes a 20-frame strip once and serves it', async () => {
    const it0 = await library.addUpload(makeLetterboxClip(12), '클립.mp4');
    for (let i = 0; i < 60 && (await library.listLibrary())[0].status !== 'ready'; i++) await new Promise((r) => setTimeout(r, 250));
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '' });
    const r = await app.inject({ method: 'GET', url: `/api/library/${it0.id}/filmstrip` });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('image/jpeg');
    const file = `${library.libraryDir(it0.id)}/filmstrip.jpg`;
    expect(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim()).toBe('1920,108');
    expect((await app.inject({ method: 'GET', url: '/api/library/nope/filmstrip' })).statusCode).toBe(404);
  }, 60000);
});
