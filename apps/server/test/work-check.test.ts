import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { checkWork, summarizeWork, type WorkShort } from '../src/youtube/work-check';
import { useTempHome } from './helpers';

const now = new Date('2026-12-15T00:00:00Z');
const short = (id: string, views: number, publishedAt: string): WorkShort => ({ videoId: id, title: id, channel: 'c', views, publishedAt, url: `u/${id}` });

describe('summarizeWork', () => {
  it('reports high demand and long-lived shorts', () => {
    const r = summarizeWork('더 글로리', [
      short('a', 1_810_000, '2024-03-01T00:00:00Z'),
      short('b', 400_000, '2024-11-01T00:00:00Z'),
      short('c', 90_000, '2025-06-01T00:00:00Z'),
      short('d', 50_000, '2026-10-01T00:00:00Z'),
    ], now);
    expect(r.demand).toBe('high');
    expect(r.longevity).toBe('good');
    expect(r.oldCount).toBe(3);
    expect(r.oldest).toBe('2024-03-01T00:00:00Z');
    expect(r.top[0].videoId).toBe('a');
    expect(r.notes.join(' ')).toContain('181만');
  });
  it('flags works with no long-lived shorts', () => {
    const r = summarizeWork('신작', [short('a', 20_000, '2026-11-01T00:00:00Z')], now);
    expect(r.demand).toBe('low');
    expect(r.longevity).toBe('none');
    expect(r.notes.join(' ')).toContain('배급사');
  });
  it('handles no results', () => {
    const r = summarizeWork('없는 작품', [], now);
    expect(r).toMatchObject({ count: 0, demand: 'unknown', longevity: 'unknown' });
  });
});

describe('checkWork', () => {
  const saved = { yt: process.env.YT_API_KEY, youtube: process.env.YOUTUBE_API_KEY };
  afterEach(() => {
    if (saved.yt === undefined) delete process.env.YT_API_KEY; else process.env.YT_API_KEY = saved.yt;
    if (saved.youtube === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = saved.youtube;
  });
  it('searches shorts by view count without downloading videos', async () => {
    process.env.YT_API_KEY = 'key';
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(url);
      const body = url.includes('/search?')
        ? { items: [{ id: { videoId: 'v1' }, snippet: { title: 'A &amp; B', channelTitle: 'ch', publishedAt: '2024-01-01T00:00:00Z' } }] }
        : { items: [{ id: 'v1', statistics: { viewCount: '2500000' } }] };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as typeof fetch;
    const r = await checkWork('카지노', fetchImpl, now);
    expect(urls[0]).toContain('order=viewCount');
    expect(urls.every((u) => u.includes('googleapis.com'))).toBe(true);
    expect(r.top[0]).toMatchObject({ title: 'A & B', views: 2_500_000 });
    expect(r.longevity).toBe('some');
  });
  it('route asks for the API key when missing', async () => {
    useTempHome();
    delete process.env.YT_API_KEY;
    delete process.env.YOUTUBE_API_KEY;
    const fetchImpl = (async () => { throw new Error('네트워크를 쓰면 안 돼요'); }) as unknown as typeof fetch;
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '', fetch: fetchImpl } as any);
    const r = await app.inject({ method: 'GET', url: '/api/work-check?title=x' });
    expect(r.statusCode).toBe(400);
    expect(r.json().message).toContain('YOUTUBE_API_KEY');
  });
});
