import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';

describe('store', () => {
  let src = '';
  beforeEach(() => {
    useTempHome();
    src = join(tmpdir(), 'clip.mov');
    writeFileSync(src, 'fake');
  });

  it('creates a project folder with a copied source and lists it', async () => {
    const p = await store.createProject({ file: src, prompt: '긴장감 있게', work });
    expect(p.status).toBe('uploaded');
    expect(existsSync(join(store.projectDir(p.id), 'source.mov'))).toBe(true);
    expect((await store.listProjects()).map((x) => x.id)).toEqual([p.id]);
  });

  it('round-trips timeline and json files', async () => {
    const p = await store.createProject({ file: src, prompt: 'x', work });
    await store.saveJson(p.id, 'utterances.json', [{ start: 0, end: 1, text: '안녕' }]);
    expect(await store.loadJson(p.id, 'utterances.json')).toEqual([{ start: 0, end: 1, text: '안녕' }]);
    expect(await store.loadTimeline(p.id)).toBeNull();
  });

  it('reports recent formats and titles newest first', async () => {
    const a = await store.createProject({ file: src, prompt: 'x', work });
    await store.updateProject(a.id, { format: 'story-recap', titles: ['첫 제목', '둘'] });
    await new Promise((r) => setTimeout(r, 5));
    const b = await store.createProject({ file: src, prompt: 'x', work });
    await store.updateProject(b.id, { format: 'movie-message', titles: ['두 번째', '둘'] });
    expect(await store.recentFormats()).toEqual(['movie-message', 'story-recap']);
    expect(await store.recentTitles()).toEqual(['두 번째 / 둘', '첫 제목 / 둘']);
  });

  it('accumulates cost', async () => {
    const p = await store.createProject({ file: src, prompt: 'x', work });
    await store.addCost(p.id, 0.01);
    await store.addCost(p.id, 0.02);
    expect((await store.getProject(p.id)).costUsd).toBeCloseTo(0.03);
  });

  it('marks projects left in a busy status as interrupted errors', async () => {
    const a = await store.createProject({ file: src, prompt: 'x', work });
    await store.updateProject(a.id, { status: 'rendering' });
    const b = await store.createProject({ file: src, prompt: 'x', work });
    await store.updateProject(b.id, { status: 'draft' });
    await store.recoverInterrupted();
    expect((await store.getProject(a.id)).status).toBe('error');
    expect((await store.getProject(a.id)).error).toBe('작업이 중단됐어요. 다시 시도해 주세요');
    expect((await store.getProject(b.id)).status).toBe('draft');
  });
});
