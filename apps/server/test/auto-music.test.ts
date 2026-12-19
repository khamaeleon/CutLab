import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { QUICK_MUSIC, type Timeline } from '@cutlab/core';
import { addAutoMusic, AUTO_MUSIC_FILE, LIBRARY_SEC, MUSIC_LIBRARY_DIR, musicPrompt } from '../src/music/auto';
import { loadConfig } from '../src/config';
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
  beforeEach(async () => {
    process.env.ELEVENLABS_API_KEY = 'sk_test';
    await rm(join(loadConfig().home, MUSIC_LIBRARY_DIR), { recursive: true, force: true }); // 테스트마다 빈 모음에서
  });

  it('지시문에 제목·내레이션을 넣고 강조 괄호는 뺀다', () => {
    const prompt = musicPrompt(timeline());
    expect(prompt).toContain('Instrumental');
    expect(prompt).toContain('교실이 뒤집혔다');
    expect(prompt).toContain('새 선생님이 나타났습니다');
    expect(prompt).not.toContain('[');
  });

  it('고른 장르의 곡을 처음 한 번만 만들어 모음에 두고, 다음 영상부터는 그 곡을 그대로 쓴다', async () => {
    const id = await project(true);
    await store.saveTimeline(id, { ...timeline(), musicMood: 'uplifting' });
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(Buffer.from('mp3-bytes'), { status: 200 }));
    await addAutoMusic(id, { fetch: fetchMock as unknown as typeof fetch });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toContain('/v1/music');
    const body = JSON.parse(String(init!.body));
    expect(body.force_instrumental).toBe(true);
    expect(body.music_length_ms).toBe(LIBRARY_SEC * 1000); // 어떤 영상에도 쓰게 3분 넘게
    expect(body.prompt).toContain('triumphant');
    expect(await readFile(join(loadConfig().home, MUSIC_LIBRARY_DIR, 'uplifting.mp3'), 'utf8')).toBe('mp3-bytes');
    expect(await readFile(join(store.projectDir(id), AUTO_MUSIC_FILE), 'utf8')).toBe('mp3-bytes');
    expect((await store.loadTimeline(id))!.music).toEqual({ file: AUTO_MUSIC_FILE, ...QUICK_MUSIC });
    const p = await store.getProject(id);
    expect(p.music).toEqual({ file: AUTO_MUSIC_FILE, name: '자동 배경음악(통쾌·희망)' });
    expect(p.status).toBe('draft');
    expect(p.costUsd).toBeCloseTo(0.5, 4);

    // 같은 장르의 다음 영상은 만들지 않고(비용 없음) 모음 곡을 복사한다. 키가 없어도 된다
    delete process.env.ELEVENLABS_API_KEY;
    const next = await project(true);
    await store.saveTimeline(next, { ...timeline(), musicMood: 'uplifting' });
    await addAutoMusic(next, { fetch: fetchMock as unknown as typeof fetch });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await readFile(join(store.projectDir(next), AUTO_MUSIC_FILE), 'utf8')).toBe('mp3-bytes');
    expect((await store.getProject(next)).costUsd ?? 0).toBe(0);
  });

  it('장르가 없으면 긴장, 모음 곡보다 긴 영상은 그 길이로 새로 만든다', async () => {
    const id = await project(true);
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(Buffer.from('mp3'), { status: 200 }));
    await addAutoMusic(id, { fetch: fetchMock as unknown as typeof fetch });
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)).prompt).toContain('suspenseful');
    const long = await project(true);
    await store.saveTimeline(long, { ...timeline(), segments: [{ id: 's1', type: 'dialogue', src: [0, 250] }] });
    await addAutoMusic(long, { fetch: fetchMock as unknown as typeof fetch });
    const body = JSON.parse(String(fetchMock.mock.calls[1]![1]!.body));
    expect(body.music_length_ms).toBe(251_000); // 영상 250초 + 여유 1초
    expect(body.prompt).toContain('선생님이 돌아왔다'); // 그 영상에 맞춘 지시문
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
