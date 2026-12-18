import { describe, expect, it, vi } from 'vitest';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { brandingSfx, introAt } from '@cutlab/templates/src/components/Branding';
import { buildApp } from '../src/app';
import * as library from '../src/library';
import { getSettings, saveSettings } from '../src/settings';
import * as store from '../src/store';
import { parseChannelRef } from '../src/youtube/channel';
import { useTempHome } from './helpers';

const CH = 'UC3X7AIpcUu6EzzE5LlDX04w';
const ytFetch = () => vi.fn(async (url: string) => {
  if (url.startsWith('https://www.googleapis.com/youtube/v3/channels')) return new Response(JSON.stringify({ items: [{ id: CH, snippet: {
    title: '콕! View', customUrl: '@cokview', description: '명장면만 콕! 찾았습니다.\n\n문의: x', thumbnails: { high: { url: 'https://yt3.ggpht.com/abc=s800' } },
  } }] }), { status: 200 });
  if (url.startsWith('https://yt3.ggpht.com/')) return new Response(Buffer.from('jpg-bytes'), { status: 200 });
  return new Response('{}', { status: 404 });
});

describe('채널 오프닝·엔딩 카드', () => {
  useTempHome();

  it('채널 주소에서 id나 핸들을 뽑는다', () => {
    expect(parseChannelRef(`https://www.youtube.com/channel/${CH}`)).toEqual({ id: CH });
    expect(parseChannelRef(`https://www.youtube.com/channel/${CH}?si=x`)).toEqual({ id: CH });
    expect(parseChannelRef('https://www.youtube.com/@cokview/shorts')).toEqual({ handle: 'cokview' });
    expect(parseChannelRef('@cokview')).toEqual({ handle: 'cokview' });
    expect(parseChannelRef('https://example.com/x')).toBeUndefined();
  });

  it('유튜브에서 채널 정보를 가져와 설정에 넣고 오프닝·엔딩을 켠다', async () => {
    process.env.YOUTUBE_API_KEY = 'test-key';
    const app = buildApp({ fetch: ytFetch() as unknown as typeof fetch });
    try {
      const res = await app.inject({ method: 'POST', url: '/api/settings/channel', payload: { url: `https://www.youtube.com/channel/${CH}` } });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ channelName: '콕! View', channelHandle: '@cokview', channelTagline: '명장면만 콕! 찾았습니다.', channelIcon: 'channel-icon.jpg', branding: { intro: true, endCard: true } });
      const icon = await app.inject({ method: 'GET', url: '/api/settings/channel-icon' });
      expect(icon.statusCode).toBe(200);
      expect(icon.body).toBe('jpg-bytes');
      const bad = await app.inject({ method: 'POST', url: '/api/settings/channel', payload: { url: 'https://example.com' } });
      expect(bad.statusCode).toBe(400);
    } finally { delete process.env.YOUTUBE_API_KEY; await app.close(); }
  });

  it('켜 두면 바로 만들기 프로젝트에 채널 정보와 로고를 담는다', async () => {
    await mkdir(process.env.CUTLAB_HOME!, { recursive: true });
    await writeFile(join(process.env.CUTLAB_HOME!, 'channel-icon.jpg'), 'jpg-bytes');
    await saveSettings({ channelName: '콕! View', channelHandle: '@cokview', channelTagline: '명장면만 콕! 찾았습니다.', channelIcon: 'channel-icon.jpg', branding: { intro: true, endCard: true } });
    const item = await library.createPending('archive', '원본', { title: '원본', license: 'Public Domain', sourceUrl: 'https://example.org', sourceName: '원본' });
    await mkdir(library.libraryDir(item.id), { recursive: true });
    await writeFile(join(library.libraryDir(item.id), 'source.mp4'), 'test');
    await library.updateItem(item.id, { status: 'ready', file: 'source.mp4', duration: 600 });
    const app = buildApp({ runPipeline: async () => {}, render: async () => 'output.mp4' });
    try {
      const id = (await app.inject({ method: 'POST', url: '/api/projects/quick', payload: { libraryId: item.id } })).json().id;
      await vi.waitFor(async () => expect(['error', 'done', 'draft']).toContain((await store.getProject(id)).status));
      const p = await store.getProject(id);
      expect(p.branding).toEqual({ name: '콕! View', handle: '@cokview', tagline: '명장면만 콕! 찾았습니다.', logo: 'channel-icon.jpg', intro: true, endCard: true });
      expect(await readFile(join(store.projectDir(id), 'channel-icon.jpg'), 'utf8')).toBe('jpg-bytes');
    } finally { await app.close(); }
    expect((await getSettings()).branding).toEqual({ intro: true, endCard: true });
  });

  it('효과음은 훅이 끝날 때 휙·딱, 엔딩 카드에서 휙·딸깍·딸깍·띵', () => {
    const t = {
      version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: '', source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
      segments: [{ id: 's1', type: 'dialogue', src: [0, 6] }, { id: 's2', type: 'dialogue', src: [10, 20] }], targetSec: 60, confirmed: false, overrides: [],
      branding: { name: '콕! View', intro: true, endCard: true },
    } as never as import('@cutlab/core').Timeline;
    expect(introAt(t)).toBe(6);
    expect(brandingSfx(t).map((c) => `${c.name}@${Math.round(c.at * 100) / 100}`)).toEqual(['whoosh@6', 'pop@6.35', 'whoosh@16', 'click@17.15', 'click@17.9', 'ding@18.05']);
  });

  it('엔딩 카드 내레이션을 같은 목소리로 만들고, 채널 엔딩 음악은 한 번만 만들어 프로젝트마다 복사한다', async () => {
    const { END_CARD_NARRATION } = await import('@cutlab/core');
    const { narrateAll } = await import('../src/tts/narrate');
    const { addOutro, OUTRO_FILE } = await import('../src/music/auto');
    const make = async () => {
      const p = await store.createProject({ file: undefined as never, clips: [], prompt: '', work: { title: 't' }, editingPreset: 'reference-story' });
      await store.saveTimeline(p.id, {
        version: 2, editingPreset: 'reference-story', format: 'story-recap', title: ['a', 'b'], workTitle: '', source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
        segments: [{ id: 's1', type: 'dialogue', src: [0, 6] }], targetSec: 60, confirmed: false, overrides: [],
        branding: { name: '콕! View', intro: true, endCard: true },
      });
      return p.id;
    };
    const id = await make();
    const spoken: string[] = [];
    const provider = { synthesize: async (text: string, o: { outFile: string }) => { spoken.push(text); await writeFile(o.outFile, 'mp3'); return { durationMs: 2500 }; } };
    const t = await narrateAll(id, provider as never);
    expect(spoken).toEqual([END_CARD_NARRATION]);
    expect(t.branding?.voice).toMatchObject({ durationMs: 2500 });
    // 같은 문장·목소리면 다시 만들지 않는다
    await narrateAll(id, provider as never);
    expect(spoken).toHaveLength(1);

    process.env.ELEVENLABS_API_KEY = 'sk_test';
    const fetchMock = vi.fn(async () => new Response(Buffer.from('outro-bytes'), { status: 200 }));
    try {
      await addOutro(id, { fetch: fetchMock as unknown as typeof fetch });
      const id2 = await make();
      await addOutro(id2, { fetch: fetchMock as unknown as typeof fetch });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      for (const pid of [id, id2]) {
        expect((await store.loadTimeline(pid))!.branding?.outro).toBe(OUTRO_FILE);
        expect(await readFile(join(store.projectDir(pid), OUTRO_FILE), 'utf8')).toBe('outro-bytes');
      }
    } finally { delete process.env.ELEVENLABS_API_KEY; }
  });

  it('오프닝 음악의 큰 한 방 시각을 재고, 한 번 만든 곡을 프로젝트에 넣는다', async () => {
    const { execa } = await import('execa');
    const { addIntroMusic, measureHit, INTRO_FILE } = await import('../src/music/auto');
    const home = process.env.CUTLAB_HOME!;
    await mkdir(home, { recursive: true });
    // 2초 조용한 소리 → 2초부터 큰 소리 1초 → 다시 조용히
    const shared = join(home, INTRO_FILE);
    await execa('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='if(between(t,2,3),0.9,0.02)*sin(2*PI*220*t)':d=5", shared]);
    const hit = await measureHit(shared);
    expect(hit).toBeGreaterThan(1.7);
    expect(hit).toBeLessThan(2.4);
    const p = await store.createProject({ file: undefined as never, clips: [], prompt: '', work: { title: 't' }, editingPreset: 'reference-story' });
    await store.saveTimeline(p.id, {
      version: 2, editingPreset: 'reference-story', format: 'story-recap', title: ['a', 'b'], workTitle: '', source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
      segments: [{ id: 's1', type: 'dialogue', src: [0, 6] }], targetSec: 60, confirmed: false, overrides: [],
      branding: { name: '콕! View', intro: true, endCard: false },
    });
    const fetchMock = vi.fn();
    await addIntroMusic(p.id, { fetch: fetchMock as unknown as typeof fetch });
    expect(fetchMock).not.toHaveBeenCalled(); // 이미 있으면 새로 만들지 않는다
    const im = (await store.loadTimeline(p.id))!.branding?.introMusic;
    expect(im?.file).toBe(INTRO_FILE);
    expect(im?.hitSec).toBeCloseTo(hit, 2);
  });

  it('저장된 편집표 프로젝트는 엔딩 문장도 내레이션과 같은 목소리로 미리 녹음한 파일을 쓴다', async () => {
    const { narrateAll } = await import('../src/tts/narrate');
    const p = await store.createProject({ file: undefined as never, clips: [], prompt: '', work: { title: 't' }, editingPreset: 'reference-story', quickPlan: 'ep1-highlight' });
    await store.saveTimeline(p.id, {
      version: 2, editingPreset: 'reference-story', format: 'story-recap', title: ['a', 'b'], workTitle: '', source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
      segments: [{ id: 's1', type: 'dialogue', src: [0, 6] }], targetSec: 60, confirmed: false, overrides: [],
      branding: { name: '콕! View', intro: true, endCard: true },
    });
    const spoken: string[] = [];
    const provider = { synthesize: async (text: string) => { spoken.push(text); return { durationMs: 1 }; } };
    const t = await narrateAll(p.id, provider as never);
    expect(spoken).toEqual([]);
    expect(t.branding?.voice?.file).toBe('audio/endcard-preset.mp3');
    expect(t.branding?.voice?.textHash).toMatch(/^preset-/);
    expect(t.branding!.voice!.durationMs).toBeGreaterThan(3000);
  });
});
