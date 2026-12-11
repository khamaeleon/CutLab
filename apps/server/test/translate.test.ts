import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import { translateProject } from '../src/translate';
import * as store from '../src/store';
import type { VoiceProvider } from '../src/tts/types';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

const tl = (): Timeline => ({
  version: 2, format: 'story-recap', title: ['몇 번을 살려줬는데', '결국 [배신]'], workTitle: '테스트 작품',
  source: { width: 1920, height: 770, duration: 12, crop: [0, 155, 1920, 770] },
  segments: [
    { id: 's1', type: 'narrate', src: [0, 4], narration: '그는 결국 [배신]했죠', caption: 'auto', audio: { file: 'audio/s1.mp3', durationMs: 3000, textHash: 'x' } },
    { id: 's2', type: 'dialogue', src: [4, 6] },
  ],
  commentCard: { text: '여러분이라면?', at: 2, dur: 3 },
  thumbnail: { frameTime: 3, text: ['썸네일', '[둘째]'] },
  confirmed: true, overrides: ['format-repeat'],
});

/** 받은 문자열마다 "EN:"을 붙여 돌려주는 가짜 번역기. */
function fakeClient(opts: { wrongCount?: boolean } = {}) {
  const calls: any[] = [];
  return {
    calls,
    responses: {
      create: async (args: any) => {
        calls.push(args);
        const items: string[] = JSON.parse(args.input[1].content[0].text.split("\n").pop()).map((x: any) => x.text);
        const out = opts.wrongCount ? items.slice(1) : items.map((s) => `EN:${s}`);
        return { output_text: JSON.stringify({ items: out }), usage: { input_tokens: 10, output_tokens: 10 } };
      },
    },
  };
}
function fakeVoice(): VoiceProvider & { calls: Array<{ text: string; instructions: string }> } {
  const calls: Array<{ text: string; instructions: string }> = [];
  return {
    calls,
    async synthesize(text, o) {
      calls.push({ text, instructions: o.instructions });
      writeFileSync(o.outFile, 'mp3');
      return { durationMs: 3000 };
    },
  };
}

describe('translateProject', () => {
  let id = '';
  beforeEach(async () => {
    useTempHome();
    id = (await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work })).id;
    const dir = store.projectDir(id);
    await copyFile(makeLetterboxClip(12), join(dir, 'proxy.mp4'));
    await store.saveJson(id, 'preprocess.json', { duration: 12, crop: [0, 155, 1920, 770], cuts: [], keyframes: [] });
    await store.saveJson(id, 'utterances.json', [{ start: 4.2, end: 5.8, text: '배신이야' }]);
    await store.saveJson(id, 'metadata.json', { title: '제목', description: '설명', hashtags: ['쇼츠'] });
    await store.saveTimeline(id, tl());
    await store.updateProject(id, { status: 'done' });
  });

  it('makes a new project with translated text, shared source and fresh voice', async () => {
    const voice = fakeVoice();
    const newId = await translateProject(id, 'en', { client: fakeClient(), voice });
    expect(newId).not.toBe(id);
    const t = (await store.loadTimeline(newId))!;
    expect(t.language).toBe('en');
    expect(t.title).toEqual(['EN:몇 번을 살려줬는데', 'EN:결국 [배신]']);
    expect((t.segments[0] as any).narration).toBe('EN:그는 결국 [배신]했죠');
    expect((t.segments[1] as any).caption).toBe('EN:배신이야');
    expect(t.commentCard!.text).toBe('EN:여러분이라면?');
    expect(t.thumbnail!.text).toEqual(['EN:썸네일', 'EN:[둘째]']);
    expect(t.confirmed).toBe(false);
    expect(t.overrides).toEqual([]);
    expect((t.segments[0] as any).audio.file).not.toBe('audio/s1.mp3');
    expect(voice.calls[0].text).toBe('EN:그는 결국 배신했죠');
    expect(voice.calls[0].instructions).toContain('English');
    const a = statSync(join(store.projectDir(id), 'proxy.mp4'));
    const b = statSync(join(store.projectDir(newId), 'proxy.mp4'));
    expect(b.ino === a.ino || b.size === a.size).toBe(true);
    expect(existsSync(join(store.projectDir(newId), 'utterances.json'))).toBe(true);
    const p = await store.getProject(newId);
    expect(p.translatedFrom).toEqual({ id, lang: 'en' });
    expect(p.status).toBe('draft');
    expect(p.upload).toBeUndefined();
    expect((await store.loadJson<any>(newId, 'metadata.json')).title).toBe('EN:제목');
  });

  it('refuses when the translation comes back with the wrong number of lines', async () => {
    await expect(translateProject(id, 'en', { client: fakeClient({ wrongCount: true }), voice: fakeVoice() })).rejects.toThrow('번역');
  });
});

describe('translate route', () => {
  beforeEach(() => useTempHome());
  it('checks the language and needs a script', async () => {
    const p = await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work });
    await store.updateProject(p.id, { status: 'draft' });
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '' });
    expect((await app.inject({ method: 'POST', url: `/api/projects/${p.id}/translate`, payload: { lang: 'fr' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/api/projects/${p.id}/translate`, payload: { lang: 'en' } })).statusCode).toBe(409);
  });
});
