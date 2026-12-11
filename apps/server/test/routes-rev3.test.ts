import { beforeEach, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import { saveSettings } from '../src/settings';
import { ensureSfx } from '../src/sfx';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';

const tl = (): Timeline => ({
  version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: 'w',
  source: { width: 1920, height: 770, duration: 12, crop: [0, 155, 1920, 770] },
  segments: [{ id: 's1', type: 'narrate', src: [0, 4], narration: 'x', caption: 'auto' }],
  confirmed: false, overrides: [],
});
const app = () => buildApp({ runPipeline: async () => undefined, render: async () => '' });

describe('rev3 detail fields', () => {
  beforeEach(() => useTempHome());
  it('includes the channel name and whether a thumbnail exists', async () => {
    await saveSettings({ channelName: '명장면 해부' });
    const src = join(tmpdir(), 'c.mov');
    writeFileSync(src, 'x');
    const p = await store.createProject({ file: src, prompt: 'x', work });
    await store.saveTimeline(p.id, tl());
    let d = (await app().inject({ method: 'GET', url: `/api/projects/${p.id}` })).json();
    expect(d.channel).toEqual({ name: '명장면 해부' });
    expect(d.hasThumbnail).toBe(false);
    writeFileSync(join(store.projectDir(p.id), 'thumbnail.png'), 'png');
    d = (await app().inject({ method: 'GET', url: `/api/projects/${p.id}` })).json();
    expect(d.hasThumbnail).toBe(true);
  });

  it('serves sound effects for the preview and rejects unknown names', async () => {
    await ensureSfx();
    expect((await app().inject({ method: 'GET', url: '/api/sfx/pop.wav' })).statusCode).toBe(200);
    expect((await app().inject({ method: 'GET', url: '/api/sfx/..%2Fsettings.json' })).statusCode).toBe(404);
  }, 60000);
});
