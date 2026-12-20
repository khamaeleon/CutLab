import { beforeEach, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Timeline } from '@cutlab/core';
import * as store from '../src/store';
import { narrateAll } from '../src/tts/narrate';
import type { VoiceProvider } from '../src/tts/types';
import { useTempHome, work } from './helpers';

const timeline: Timeline = {
  version: 2,
  format: 'story-recap',
  title: ['a', 'b'],
  workTitle: '테스트 작품',
  source: { width: 1920, height: 770, duration: 60, crop: [0, 154, 1920, 770] },
  segments: [
    { id: 's1', type: 'narrate', src: [0, 3], narration: '첫째 문장', caption: 'auto' },
    { id: 's2', type: 'dialogue', src: [3, 5] },
    { id: 's3', type: 'narrate', src: [5, 8], narration: '셋째 문장', caption: 'auto' },
    { id: 's4', type: 'freeze', src: 8, dur: 1, narration: '넷째 문장' },
  ],
  confirmed: false,
  overrides: [],
};

function fakeProvider(failOn?: string): VoiceProvider & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async synthesize(text, opts) {
      calls.push(text);
      if (text === failOn) throw new Error('boom');
      writeFileSync(opts.outFile, 'mp3');
      return { durationMs: 4000 };
    },
  };
}

describe('narrateAll', () => {
  let id = '';
  beforeEach(async () => {
    useTempHome();
    const src = join(tmpdir(), 'c.mov');
    writeFileSync(src, 'x');
    id = (await store.createProject({ file: src, prompt: 'x', work })).id;
    await store.saveTimeline(id, timeline);
  });

  it('voices every narration and fits durations', async () => {
    const p = fakeProvider();
    const t = await narrateAll(id, p);
    expect(p.calls).toEqual(['첫째 문장', '셋째 문장', '넷째 문장']);
    expect(t.segments[0].src).toEqual([0, 4.25]);
    expect((t.segments[3] as any).dur).toBe(4.25);
    expect((t.segments[0] as any).audio.file).toMatch(/^audio\/s1-[0-9a-f]{8}\.mp3$/);
    expect((await store.getProject(id)).status).toBe('draft');
  });

  it('only re-voices changed sentences', async () => {
    await narrateAll(id, fakeProvider());
    const t = (await store.loadTimeline(id))!;
    (t.segments[2] as any).narration = '바뀐 문장';
    await store.saveTimeline(id, t);
    const p = fakeProvider();
    await narrateAll(id, p);
    expect(p.calls).toEqual(['바뀐 문장']);
  });

  it('영상별 음성 속도가 바뀌면 다시 만들고, 구간 감정을 목소리에 넘긴다', async () => {
    await narrateAll(id, fakeProvider());
    const t = (await store.loadTimeline(id))!;
    await store.saveTimeline(id, { ...t, voiceSpeed: 1.4, segments: t.segments.map((s) => (s.id === 's4' ? { ...s, voiceEmotion: 'cheerful' as const } : s)) });
    const emotions: Array<string | undefined> = [];
    const p = fakeProvider();
    const spy: VoiceProvider = { synthesize: async (text, opts) => { emotions.push(opts.emotion); return p.synthesize(text, opts); } };
    await narrateAll(id, spy);
    expect(p.calls).toEqual(['첫째 문장', '셋째 문장', '넷째 문장']);
    expect(emotions[2]).toBe('cheerful');
  });

  it('keeps successful segments and names the failed one', async () => {
    await expect(narrateAll(id, fakeProvider('셋째 문장'))).rejects.toThrow('s3');
    const t = (await store.loadTimeline(id))!;
    expect((t.segments[0] as any).audio).toBeDefined();
    expect((t.segments[2] as any).audio).toBeUndefined();
    const p = await store.getProject(id);
    expect(p.status).toBe('error');
    expect(p.error).toContain('s3');
  });

  it('uses the project voice and emotion and re-voices when the voice changes', async () => {
    const seen: Array<{ voice: string; instructions: string }> = [];
    const provider: VoiceProvider = {
      async synthesize(_t, o) {
        seen.push({ voice: o.voice, instructions: o.instructions });
        writeFileSync(o.outFile, 'mp3');
        return { durationMs: 1000 };
      },
    };
    await store.updateProject(id, { style: { perspective: 'auto', narrationShare: 'auto', voice: 'coral', emotion: 'warm' } });
    await narrateAll(id, provider);
    expect(seen.every((s) => s.voice === 'coral' && s.instructions.includes('따뜻'))).toBe(true);
    await store.updateProject(id, { style: { perspective: 'auto', narrationShare: 'auto', voice: 'onyx', emotion: 'warm' } });
    await narrateAll(id, provider);
    expect(seen).toHaveLength(6);
  });

  it('sends narration without highlight brackets to TTS', async () => {
    const t = (await store.loadTimeline(id))!;
    (t.segments[0] as any).narration = '결국 [배신]했죠';
    await store.saveTimeline(id, t);
    const p = fakeProvider();
    await narrateAll(id, p);
    expect(p.calls[0]).toBe('결국 배신했죠');
  });

  it('records TTS cost by audio minutes', async () => {
    await narrateAll(id, fakeProvider());
    // 3 × 4s = 12s = 0.2min × $0.015
    expect((await store.getProject(id)).costUsd).toBeCloseTo(0.003);
  });
});
