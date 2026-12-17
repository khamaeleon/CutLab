import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { defaultRecipe } from '@cutlab/core';
import { buildApp } from '../src/app';
import * as library from '../src/library';
import * as store from '../src/store';
import { useTempHome } from './helpers';

describe('단계별 만들기 2: 참고 스타일 레시피로 만들기', () => {
  beforeEach(() => { useTempHome(); });
  it('참고 스타일 레시피를 받아 화면 색에 적용하고, 렌더링 전 검토할 수 있게 초안에서 멈춘다', async () => {
    const item = await library.createPending('archive', '원본', { title: '원본', license: 'Public Domain', sourceUrl: 'https://example.org', sourceName: '원본' });
    await mkdir(library.libraryDir(item.id), { recursive: true });
    await writeFile(join(library.libraryDir(item.id), 'source.mp4'), 'test');
    await library.updateItem(item.id, { status: 'ready', file: 'source.mp4', duration: 60 });
    const rendered: string[] = [];
    const app = buildApp({
      runPipeline: async (id) => { await store.updateProject(id, { status: 'draft' }); },
      render: async (id) => { rendered.push(id); return 'output.mp4'; },
    });
    try {
      const bad = await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id, recipe: { avgCutSec: 'x' } } });
      expect(bad.statusCode).toBe(400);
      expect(JSON.stringify(bad.json())).toContain('참고 스타일 정보를 읽지 못했어요');
      const r = defaultRecipe();
      const res = await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id, recipe: { ...r, colors: { ...r.colors, accent: '#ff0000' } } } });
      expect(res.statusCode).toBe(202);
      const id = res.json().id;
      await vi.waitFor(async () => expect((await store.getProject(id)).status).toBe('draft'));
      const p = await store.getProject(id);
      expect(p.recipe?.colors.accent).toBe('#ff0000');
      expect(p.style?.layout?.accentColor).toBe('#ff0000');
      expect(rendered).toEqual([]);
    } finally { await app.close(); }
  });

  it('저장된 편집표와 길이가 같은 원본이어도 레시피가 있으면 편집표를 쓰지 않는다', async () => {
    const item = await library.createPending('archive', '원본', { title: '원본', license: 'Public Domain', sourceUrl: 'https://example.org', sourceName: '원본' });
    await mkdir(library.libraryDir(item.id), { recursive: true });
    await writeFile(join(library.libraryDir(item.id), 'source.mp4'), 'test');
    await library.updateItem(item.id, { status: 'ready', file: 'source.mp4', duration: 2959.67 });
    const app = buildApp({ runPipeline: async (id) => { await store.updateProject(id, { status: 'draft' }); }, render: async () => 'output.mp4' });
    try {
      const res = await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id, recipe: defaultRecipe() } });
      expect(res.statusCode).toBe(202);
      expect((await store.getProject(res.json().id)).quickPlan).toBeUndefined();
      const plain = await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id } });
      expect((await store.getProject(plain.json().id)).quickPlan).toBe('ep1-highlight');
    } finally { await app.close(); }
  });
});
