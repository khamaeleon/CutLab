import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isVoice } from '@cutlab/core';
import { buildApp } from '../src/app';
import { elevenVoice, listStoryVoices, resetStoryVoices } from '../src/tts/elevenlabs';
import { routedVoice } from '../src/tts/route';
import type { VoiceProvider } from '../src/tts/types';
import { useTempHome } from './helpers';

type Req = { url: string; init?: RequestInit };
const fakeFetch = (reqs: Req[], respond: (r: Req) => Response) =>
  (async (url: string, init?: RequestInit) => {
    const r = { url: String(url), init };
    reqs.push(r);
    return respond(r);
  }) as unknown as typeof fetch;

describe('ElevenLabs voice', () => {
  it('accepts ElevenLabs voice ids next to the OpenAI voices', () => {
    expect(isVoice('nova')).toBe(true);
    expect(isVoice('el:21m00Tcm4TlvDq8ikWAM')).toBe(true);
    expect(isVoice('el:')).toBe(false);
    expect(isVoice('el:../../etc')).toBe(false);
    expect(isVoice('robot')).toBe(false);
  });

  it('synthesizes with the voice id, model and emotion settings and writes the mp3', async () => {
    const reqs: Req[] = [];
    const out = join(mkdtempSync(join(tmpdir(), 'el-')), 's1.mp3');
    const v = elevenVoice({
      apiKey: 'test-key',
      model: 'eleven_multilingual_v2',
      fetch: fakeFetch(reqs, () => new Response(Buffer.from('MP3DATA'), { status: 200, headers: { 'content-type': 'audio/mpeg' } })),
      probe: async () => 4321,
    });
    const r = await v.synthesize('안녕하세요', { voice: 'el:21m00Tcm4TlvDq8ikWAM', instructions: '무시됨', emotion: 'cheerful', outFile: out });
    expect(r.durationMs).toBe(4321);
    expect(readFileSync(out, 'utf8')).toBe('MP3DATA');
    expect(reqs[0].url).toBe('https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM?output_format=mp3_44100_128');
    expect((reqs[0].init!.headers as Record<string, string>)['xi-api-key']).toBe('test-key');
    const body = JSON.parse(String(reqs[0].init!.body));
    expect(body).toMatchObject({ text: '안녕하세요', model_id: 'eleven_multilingual_v2' });
    // 밝은 감정은 안정성을 낮추고 표현을 키운다
    expect(body.voice_settings.stability).toBeLessThan(0.5);
    expect(body.voice_settings.style).toBeGreaterThan(0);
  });

  it('uses the voice defaults when the emotion is auto', async () => {
    const reqs: Req[] = [];
    const out = join(mkdtempSync(join(tmpdir(), 'el-')), 's1.mp3');
    const v = elevenVoice({ apiKey: 'k', model: 'm', fetch: fakeFetch(reqs, () => new Response('x')), probe: async () => 1 });
    await v.synthesize('문장', { voice: 'el:abcDEF1234567890', instructions: '', emotion: 'auto', outFile: out });
    expect(JSON.parse(String(reqs[0].init!.body)).voice_settings).toBeUndefined();
  });

  it('explains a failed request in Korean without exposing the key', async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'el-')), 's1.mp3');
    const v = elevenVoice({ apiKey: 'secret-key', model: 'm', fetch: fakeFetch([], () => new Response('{"detail":{"message":"quota exceeded"}}', { status: 401 })), probe: async () => 1 });
    const err = await v.synthesize('문장', { voice: 'el:abcDEF1234567890', instructions: '', outFile: out }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain('ElevenLabs');
    expect((err as Error).message).toContain('401');
    expect((err as Error).message).not.toContain('secret-key');
  });

  const shared = (over: object = {}) => ({ voice_id: 'storyVoice0001', public_owner_id: 'owner1', name: '민준 ', gender: 'male', age: 'middle_aged', descriptive: 'deep', preview_url: 'https://cdn.example/p.mp3', usage_character_count_1y: 10, ...over });

  it('lists Korean storytelling voices from the voice library, most used first', async () => {
    resetStoryVoices();
    const reqs: Req[] = [];
    const f = fakeFetch(reqs, (r) => Response.json({ voices: r.url.includes('narrative_story')
      ? [shared(), shared({ voice_id: 'storyVoice0002', name: '서연', gender: 'female', age: 'young', descriptive: 'calm', usage_character_count_1y: 99 })]
      : [shared(), shared({ voice_id: 'bad/../id' }), shared({ voice_id: 'englishVoice1', language: 'en' }), shared({ voice_id: 'paidVoice0001', name: 'Jina', gender: 'female', age: 'middle_aged', descriptive: 'confident', usage_character_count_1y: 5, free_users_allowed: false })] }));
    const voices = await listStoryVoices({ apiKey: 'k', fetch: f });
    expect(voices).toEqual([
      { id: 'el:storyVoice0002', label: '서연 · 여 · 청년 · 차분함', previewUrl: 'https://cdn.example/p.mp3' },
      { id: 'el:storyVoice0001', label: '민준 · 남 · 중년 · 낮고 묵직', previewUrl: 'https://cdn.example/p.mp3' },
      { id: 'el:paidVoice0001', label: 'Jina · 여 · 중년 · 자신감 · 유료 요금제', previewUrl: 'https://cdn.example/p.mp3' },
    ]);
    expect(reqs.map((r) => r.url)).toEqual([
      expect.stringContaining('/shared-voices?page_size=30&language=ko&use_cases=narrative_story'),
      expect.stringContaining('use_cases=entertainment_tv'),
    ]);
    expect((reqs[0].init!.headers as Record<string, string>)['xi-api-key']).toBe('k');
    expect(await listStoryVoices({ apiKey: undefined, fetch: f })).toEqual([]);
    expect(await listStoryVoices({ apiKey: 'k', fetch: fakeFetch([], () => new Response('no', { status: 401 })) })).toEqual([]);
  });

  it('keeps room for drama-friendly broadcast voices next to the most used storytellers', async () => {
    resetStoryVoices();
    const many = (prefix: string, n: number, uses: number) => Array.from({ length: n }, (_, i) => shared({ voice_id: `${prefix}${String(i).padStart(8, '0')}`, usage_character_count_1y: uses - i }));
    const f = fakeFetch([], (r) => Response.json({ voices: r.url.includes('narrative_story') ? many('story', 30, 1_000_000) : many('tvshow', 30, 100) }));
    const voices = await listStoryVoices({ apiKey: 'k', fetch: f });
    expect(voices).toHaveLength(20);
    expect(voices.filter((v) => v.id.startsWith('el:tvshow'))).toHaveLength(8);
  });

  it('adds a library voice to the account the first time it is used, then speaks', async () => {
    resetStoryVoices();
    await listStoryVoices({ apiKey: 'k', fetch: fakeFetch([], () => Response.json({ voices: [shared()] })) });
    const reqs: Req[] = [];
    let added = false;
    const f = fakeFetch(reqs, (r) => {
      if (r.url.includes('/voices/add/')) return (added = true), Response.json({ voice_id: 'storyVoice0001' });
      if (!added) return Response.json({ detail: { message: 'voice not found' } }, { status: 404 });
      return new Response(new Uint8Array([1, 2, 3]));
    });
    const out = join(mkdtempSync(join(tmpdir(), 'el-add-')), 'a.mp3');
    await elevenVoice({ apiKey: 'k', model: 'm', fetch: f, probe: async () => 500 }).synthesize('안녕', { voice: 'el:storyVoice0001', instructions: '', outFile: out });
    expect(reqs.map((r) => r.url.replace('https://api.elevenlabs.io/v1', ''))).toEqual([
      '/text-to-speech/storyVoice0001?output_format=mp3_44100_128',
      '/voices/add/owner1/storyVoice0001',
      '/text-to-speech/storyVoice0001?output_format=mp3_44100_128',
    ]);
    expect(JSON.parse(String(reqs[1].init!.body))).toEqual({ new_name: '민준 ' });
    expect(readFileSync(out).length).toBe(3);
  });

  it('routes el: voices to ElevenLabs and the rest to OpenAI', async () => {
    const used: string[] = [];
    const fake = (name: string): VoiceProvider => ({ synthesize: async () => (used.push(name), { durationMs: 1 }) });
    const v = routedVoice(fake('openai'), fake('eleven'));
    await v.synthesize('a', { voice: 'nova', instructions: '', outFile: 'x' });
    await v.synthesize('a', { voice: 'el:abcDEF1234567890', instructions: '', outFile: 'x' });
    expect(used).toEqual(['openai', 'eleven']);
    const none = routedVoice(fake('openai'), undefined);
    await expect(none.synthesize('a', { voice: 'el:abcDEF1234567890', instructions: '', outFile: 'x' })).rejects.toThrow('ELEVENLABS_API_KEY');
  });
});

describe('ElevenLabs in the API', () => {
  beforeEach(() => {
    useTempHome();
    process.env.ELEVENLABS_API_KEY = 'k';
  });
  afterEach(() => {
    delete process.env.ELEVENLABS_API_KEY;
  });

  const app = () =>
    buildApp({
      voice: { synthesize: async (_t, o) => (writeFileSync(o.outFile, 'x'), { durationMs: 1000 }) },
      fetch: fakeFetch([], () => Response.json({ voices: [{ voice_id: 'abcDEF1234567890', public_owner_id: 'o', name: '지수', gender: 'female' }] })),
    });

  it('lists only the storytelling voices (old OpenAI voices are gone)', async () => {
    resetStoryVoices();
    const res = (await app().inject({ method: 'GET', url: '/api/voices' })).json();
    expect(res.voices).toEqual([{ id: 'el:abcDEF1234567890', label: '지수 · 여' }]);
    expect(res.voiceNotice).toBeUndefined();
  });

  it('explains how to get voices when ElevenLabs gives nothing', async () => {
    resetStoryVoices();
    delete process.env.ELEVENLABS_API_KEY;
    const res = (await app().inject({ method: 'GET', url: '/api/voices' })).json();
    expect(res.voices).toEqual([]);
    expect(res.voiceNotice).toContain('ELEVENLABS_API_KEY');
  });

  it('plays a sample of an ElevenLabs voice', async () => {
    const r = await app().inject({ method: 'GET', url: '/api/voices/el:abcDEF1234567890/sample?emotion=warm' });
    expect(r.statusCode).toBe(200);
  });
});
