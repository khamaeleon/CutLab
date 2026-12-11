import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync, writeFileSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import { makeThumbnail } from '../src/thumbnail';
import { saveSettings } from '../src/settings';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

const tl = (): Timeline => ({
  version: 2, format: 'movie-message', title: ['a', 'b'], workTitle: 'w',
  source: { width: 1920, height: 770, duration: 12, crop: [0, 155, 1920, 770] },
  segments: [{ id: 's1', type: 'narrate', src: [0, 4], narration: 'x', caption: 'auto' }],
  thumbnail: { frameTime: 3, text: ['AI 문구', '[둘째]'] },
  confirmed: false, overrides: [],
});

describe('makeThumbnail', () => {
  let id = '';
  const renders: any[] = [];
  const fakeRender = async (props: any, output: string) => {
    renders.push(props);
    writeFileSync(output, 'png');
  };
  beforeEach(async () => {
    useTempHome();
    renders.length = 0;
    await saveSettings({ channelName: '명장면 해부' });
    id = (await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work })).id;
    await copyFile(makeLetterboxClip(12), join(store.projectDir(id), 'proxy.mp4'));
    await store.saveTimeline(id, tl());
  });

  it('uses the AI pick by default and grabs that frame', async () => {
    const r = await makeThumbnail(id, {}, { render: fakeRender });
    expect(r.file).toBe('thumbnail.png');
    expect(existsSync(join(store.projectDir(id), 'thumb-frame.jpg'))).toBe(true);
    expect(renders[0]).toEqual({ image: 'thumb-frame.jpg', text: ['AI 문구', '[둘째]'], format: 'movie-message', channelName: '명장면 해부' });
  });

  it('saves the user frame and text back to the timeline', async () => {
    await makeThumbnail(id, { frameTime: 99, text: ['내 문구', '두 줄'] }, { render: fakeRender });
    expect((await store.loadTimeline(id))!.thumbnail).toEqual({ frameTime: 12, text: ['내 문구', '두 줄'] });
  });

  it('uses an AI-edited image when asked and records its cost', async () => {
    const r = await makeThumbnail(id, { ai: true }, {
      render: fakeRender,
      edit: async (_in, out) => {
        writeFileSync(out, 'png');
        return { cost: 0.06 };
      },
    });
    expect(renders[0].image).toBe('thumb-ai.png');
    expect(r.cost).toBe(0.06);
    expect((await store.getProject(id)).costUsd).toBeGreaterThanOrEqual(0.06);
  });

  it('falls back to the plain frame when the AI edit fails', async () => {
    const r = await makeThumbnail(id, { ai: true }, { render: fakeRender, edit: async () => { throw new Error('quota'); } });
    expect(renders[0].image).toBe('thumb-frame.jpg');
    expect(r.warning).toContain('quota');
  });
});

describe('thumbnail route', () => {
  beforeEach(() => useTempHome());
  const app = () =>
    buildApp({ runPipeline: async () => undefined, render: async () => '', thumbnail: { render: async (_p: any, out: string) => writeFileSync(out, 'png') } });

  it('needs a script first and checks the text', async () => {
    const p = await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work });
    await store.updateProject(p.id, { status: 'draft' });
    expect((await app().inject({ method: 'POST', url: `/api/projects/${p.id}/thumbnail`, payload: {} })).statusCode).toBe(409);
    await store.saveTimeline(p.id, tl());
    await store.updateProject(p.id, { status: 'draft' });
    expect((await app().inject({ method: 'POST', url: `/api/projects/${p.id}/thumbnail`, payload: { text: ['하나'] } })).statusCode).toBe(400);
    await copyFile(makeLetterboxClip(12), join(store.projectDir(p.id), 'proxy.mp4'));
    const ok = await app().inject({ method: 'POST', url: `/api/projects/${p.id}/thumbnail`, payload: { text: ['하나', '둘'] } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().file).toBe('thumbnail.png');
  });
});
