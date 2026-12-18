import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { QUICK_MUSIC, type Timeline } from '@cutlab/core';
import { addAutoMusic, AUTO_MUSIC_FILE, musicPrompt } from '../src/music/auto';
import * as store from '../src/store';
import { useTempHome } from './helpers';

const timeline = (): Timeline => ({
  version: 2, editingPreset: 'reference-story', format: 'story-recap', title: ['선생님이 돌아왔다', '[교실이 뒤집혔다]'], workTitle: '원본',
  source: { width: 1920, height: 1080, duration: 600, crop: [0, 0, 1920, 1080] },
  segments: [
    { id: 's1', type: 'dialogue', src: [10, 20] },
    { id: 's2', type: 'narrate', src: [30, 40], narration: '조용했던 학교에 [새 선생님]이 나타났습니다.', caption: 'auto' },
  ],
  targetSec: 120, confirmed: false, overrides: [],
});

async function project(autoMusic: boolean) {
  const p = await store.createProject({ file: undefined as never, clips: [], prompt: '', work: { title: '원본' }, editingPreset: 'reference-story', autoMusic });
  await store.updateProject(p.id, { status: 'draft' });
  await store.saveTimeline(p.id, timeline());
  return p.id;
}

describe('자동 배경음악', () => {
  useTempHome();
  beforeEach(() => { process.env.ELEVENLABS_API_KEY = 'sk_test'; });

  it('지시문에 제목·내레이션을 넣고 강조 괄호는 뺀다', () => {
    const prompt = musicPrompt(timeline());
    expect(prompt).toContain('Instrumental');
    expect(prompt).toContain('교실이 뒤집혔다');
    expect(prompt).toContain('새 선생님이 나타났습니다');
    expect(prompt).not.toContain('[');
  });

  it('영상 길이만큼 연주곡을 만들어 타임라인에 깔고 비용을 더한다', async () => {
    const id = await project(true);
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(Buffer.from('mp3-bytes'), { status: 200 }));
    await addAutoMusic(id, { fetch: fetchMock as unknown as typeof fetch });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toContain('/v1/music');
    const body = JSON.parse(String(init!.body));
    expect(body.force_instrumental).toBe(true);
    expect(body.music_length_ms).toBe(21_000); // 20초 + 여유 1초
    expect(await readFile(join(store.projectDir(id), AUTO_MUSIC_FILE), 'utf8')).toBe('mp3-bytes');
    expect((await store.loadTimeline(id))!.music).toEqual({ file: AUTO_MUSIC_FILE, ...QUICK_MUSIC });
    const p = await store.getProject(id);
    expect(p.music?.file).toBe(AUTO_MUSIC_FILE);
    expect(p.status).toBe('draft');
    expect(p.costUsd).toBeCloseTo(0.0525, 4);
  });

  it('자동이 아니거나 이미 음악이 있으면 만들지 않는다', async () => {
    const fetchMock = vi.fn();
    await addAutoMusic(await project(false), { fetch: fetchMock as unknown as typeof fetch });
    const id = await project(true);
    await store.saveTimeline(id, { ...timeline(), music: { file: 'music.mp3', ...QUICK_MUSIC } });
    await addAutoMusic(id, { fetch: fetchMock as unknown as typeof fetch });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('실패하면 사유만 남기고 음악 없이 계속한다', async () => {
    const id = await project(true);
    await addAutoMusic(id, { fetch: (async () => new Response('{}', { status: 402 })) as unknown as typeof fetch });
    const p = await store.getProject(id);
    expect(p.musicError).toContain('요금제');
    expect(p.status).toBe('draft');
    expect((await store.loadTimeline(id))!.music).toBeUndefined();
  });

  it('키에 음악 생성 권한이 없으면 그렇게 알려 준다', async () => {
    const id = await project(true);
    const denied = async () => new Response(JSON.stringify({ detail: { status: 'missing_permissions', message: 'missing music_generation' } }), { status: 401 });
    await addAutoMusic(id, { fetch: denied as unknown as typeof fetch });
    expect((await store.getProject(id)).musicError).toContain('음악 생성 권한');
  });
});
