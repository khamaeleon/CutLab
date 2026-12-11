import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULT_SETTINGS, SFX_NAMES } from '@cutlab/core';
import { buildApp } from '../src/app';
import { getSettings } from '../src/settings';
import { ensureSfx, sfxDir } from '../src/sfx';
import { useTempHome } from './helpers';

const app = () => buildApp({ runPipeline: async () => undefined, voice: { synthesize: async () => ({ durationMs: 1 }) }, render: async () => '' });

describe('settings', () => {
  beforeEach(() => useTempHome());
  it('starts from defaults and saves changes', async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
    const res = await app().inject({ method: 'PUT', url: '/api/settings', payload: { channelName: '명장면 해부', uploadSlots: ['19:00', '08:30'], extras: { commentCard: false, sfx: true, fx: true } } });
    expect(res.statusCode).toBe(200);
    expect(await getSettings()).toMatchObject({ channelName: '명장면 해부', uploadSlots: ['08:30', '19:00'], extras: { commentCard: false } });
  });
  it('rejects bad slots and empty names', async () => {
    expect((await app().inject({ method: 'PUT', url: '/api/settings', payload: { uploadSlots: ['25:00'] } })).statusCode).toBe(400);
    expect((await app().inject({ method: 'PUT', url: '/api/settings', payload: { channelName: '  ' } })).statusCode).toBe(400);
  });
});

describe('sfx', () => {
  beforeEach(() => useTempHome());
  it('synthesizes all eight sounds once', async () => {
    await ensureSfx();
    for (const n of SFX_NAMES) {
      const f = join(sfxDir(), `${n}.wav`);
      expect(existsSync(f)).toBe(true);
      const d = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());
      expect(d).toBeGreaterThanOrEqual(0.15);
      expect(d).toBeLessThanOrEqual(1.5);
    }
  }, 60000);
});
