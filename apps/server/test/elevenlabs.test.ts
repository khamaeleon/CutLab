import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isVoice } from '@cutlab/core';
import { buildApp } from '../src/app';
import { elevenVoice, listElevenVoices } from '../src/tts/elevenlabs';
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

  it('lists the account voices as el: ids, and nothing without a key', async () => {
    const reqs: Req[] = [];
    const f = fakeFetch(reqs, () => Response.json({ voices: [{ voice_id: 'abcDEF1234567890', name: '지수', labels: { gender: 'female' } }] }));
    expect(await listElevenVoices({ apiKey: 'k', fetch: f })).toEqual([{ id: 'el:abcDEF1234567890', label: 'ElevenLabs · 지수' }]);
    expect((reqs[0].init!.headers as Record<string, string>)['xi-api-key']).toBe('k');
    expect(await listElevenVoices({ apiKey: undefined, fetch: f })).toEqual([]);
    // 목록을 못 받아도 OpenAI 목소리는 쓸 수 있어야 한다
    expect(await listElevenVoices({ apiKey: 'k', fetch: fakeFetch([], () => new Response('no', { status: 500 })) })).toEqual([]);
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
      fetch: fakeFetch([], () => Response.json({ voices: [{ voice_id: 'abcDEF1234567890', name: '지수' }] })),
    });

  it('lists ElevenLabs voices after the OpenAI voices', async () => {
    const res = (await app().inject({ method: 'GET', url: '/api/voices' })).json();
    expect(res.voices).toHaveLength(14);
    expect(res.voices.at(-1)).toEqual({ id: 'el:abcDEF1234567890', label: 'ElevenLabs · 지수' });
  });

  it('plays a sample of an ElevenLabs voice', async () => {
    const r = await app().inject({ method: 'GET', url: '/api/voices/el:abcDEF1234567890/sample?emotion=warm' });
    expect(r.statusCode).toBe(200);
  });
});
