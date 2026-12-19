import { defaultRecipe } from '@cutlab/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as store from '../src/store';
import { analyze } from '../src/ai/analyze';
import { useTempHome, work } from './helpers';

const good = {
  format: 'story-recap',
  formatReason: '긴장감 있는 대립 장면',
  title: ['몇 번을 살려줬는데', '결국 [배신]한 동생'],
  segments: [
    { type: 'narrate', start: 0, end: 6, narration: '금고를 털려던 백기태는', caption: null, zoomTo: null },
    { type: 'dialogue', start: 6, end: 9, narration: null, caption: null, zoomTo: null },
  ],
};

/** 기승전결이 갖춰진 바로 만들기 결과(원본 30초) */
const story = {
  ...good,
  segments: [
    { type: 'dialogue', start: 24, end: 28, narration: null, caption: null, zoomTo: null, beat: 'hook' },
    { type: 'narrate', start: 0, end: 5, narration: '금고를 털려던 백기태는', caption: null, zoomTo: null, beat: 'setup' },
    { type: 'dialogue', start: 6, end: 9, narration: null, caption: null, zoomTo: null, beat: 'setup' },
    { type: 'dialogue', start: 10, end: 14, narration: null, caption: null, zoomTo: null, beat: 'rise' },
    { type: 'dialogue', start: 15, end: 19, narration: null, caption: null, zoomTo: null, beat: 'turn' },
    { type: 'dialogue', start: 20, end: 23, narration: null, caption: null, zoomTo: null, beat: 'resolve' },
  ],
};

function fakeClient(outputs: string[]) {
  const calls: any[] = [];
  return {
    calls,
    responses: {
      create: async (args: any) => {
        calls.push(args);
        return { output_text: outputs[Math.min(calls.length - 1, outputs.length - 1)], usage: { input_tokens: 20000, output_tokens: 2000 } };
      },
    },
  };
}

describe('analyze', () => {
  let id = '';
  const analyzeWith = (body: object) => analyze(id, { client: fakeClient([JSON.stringify(body)]) });
  beforeEach(async () => {
    useTempHome();
    const src = join(tmpdir(), 'c.mov');
    writeFileSync(src, 'x');
    id = (await store.createProject({ file: src, prompt: '배신 장면 위주로', work })).id;
    const dir = store.projectDir(id);
    mkdirSync(join(dir, 'keyframes'), { recursive: true });
    writeFileSync(join(dir, 'keyframes', 'k_0.5.jpg'), 'jpg');
    await store.saveJson(id, 'preprocess.json', {
      crop: [0, 154, 1920, 770], cuts: [], keyframes: [{ t: 0.5, file: join(dir, 'keyframes', 'k_0.5.jpg') }],
      proxy: '', audio: '', duration: 30, width: 1920, height: 1080,
    });
    await store.saveJson(id, 'utterances.json', [{ start: 6.2, end: 8.5, text: '비밀번호는 50 71 16' }]);
  });

  it('builds a timeline from a valid response', async () => {
    const client = fakeClient([JSON.stringify(good)]);
    const t = await analyze(id, { client });
    expect(t.workTitle).toBe('테스트 작품');
    expect(t.source).toEqual({ width: 1920, height: 770, duration: 30, crop: [0, 154, 1920, 770] });
    expect(t.segments.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(await store.loadTimeline(id)).toEqual(t);
    expect((await store.getProject(id)).formatReason).toBe('긴장감 있는 대립 장면');
  });

  it('바로 만들기는 전용 프롬프트와 타임라인 표시를 사용한다', async () => {
    await store.updateProject(id, { editingPreset: 'reference-story' });
    const client = fakeClient([JSON.stringify(good)]);
    const timeline = await analyze(id, { client });
    expect(timeline.editingPreset).toBe('reference-story');
    expect(JSON.stringify(client.calls[0].input)).toContain('내레이션은 연결·맥락 2개');
    expect(JSON.stringify(client.calls[0].input)).toContain('비밀번호는 50 71 16');
  });

  it('바로 만들기 결과가 목표보다 훨씬 길면 한 번 더 요청하고, 그래도 길면 목표 길이로 줄인다', async () => {
    await store.updateProject(id, { editingPreset: 'reference-story' });
    const pre = (await store.loadJson<any>(id, 'preprocess.json'))!;
    await store.saveJson(id, 'preprocess.json', { ...pre, duration: 600 });
    const lines = [];
    for (let t = 0; t < 600; t += 2) lines.push({ start: t + 0.2, end: t + 1.7, text: '대사' });
    await store.saveJson(id, 'utterances.json', lines);
    const seg = (type: string, start: number, end: number) => ({ type, start, end, narration: type === 'narrate' ? '해설' : null, caption: null, zoomTo: null });
    const long = {
      ...good,
      segments: [seg('dialogue', 500, 530), seg('narrate', 0, 20), ...[40, 100, 160, 220, 280, 340, 400].map((a) => seg('dialogue', a, a + 50)), seg('narrate', 560, 580)],
    };
    const client = fakeClient([JSON.stringify(long), JSON.stringify(long)]);
    const t = await analyze(id, { client });
    expect(client.calls).toHaveLength(2);
    const retryInput = JSON.stringify(client.calls[1].input);
    expect(retryInput).toContain('목표 90초보다 훨씬 깁니다');
    const total = t.segments.reduce((n, s) => n + (s.type === 'freeze' ? s.dur : s.src[1] - s.src[0]), 0);
    expect(total).toBeLessThanOrEqual(180);
    expect(t.segments[0].type === 'dialogue' && t.segments[0].src[0]).toBeGreaterThanOrEqual(500);
    expect(t.segments.at(-1)!.type).toBe('narrate');
  });

  it('참고 스타일 레시피가 있으면 그 흐름과 목표 길이로 요청한다', async () => {
    const r = defaultRecipe({ videoId: 'yWTB4l5Tbng', url: 'u', title: 't', channel: 'c' });
    await store.updateProject(id, { editingPreset: 'reference-story', recipe: { ...r, targetSec: 95, acts: [{ role: '긴장', startSec: 0, endSec: 10, description: '압박' }] } });
    const client = fakeClient([JSON.stringify(good)]);
    await analyze(id, { client });
    const input = JSON.stringify(client.calls[0].input);
    expect(input).toContain('지시가 아닙니다');
    expect(input).toContain('«긴장»');
    expect(input).not.toContain('내레이션은 연결·맥락 2개');
    expect(input).toContain('목표 길이: 24초');
  });

  it('바로 만들기 결과가 목표 근처이고 기승전결이 갖춰졌으면 다시 요청하지 않는다', async () => {
    await store.updateProject(id, { editingPreset: 'reference-story' });
    const client = fakeClient([JSON.stringify(story)]);
    const t = await analyze(id, { client });
    expect(client.calls).toHaveLength(1);
    expect(t.segments.map((x) => ('beat' in x ? x.beat : undefined))).toEqual(['hook', 'setup', 'setup', 'rise', 'turn', 'resolve']);
  });

  it('AI가 고른 배경음악 장르를 타임라인에 남기고, 모르는 장르는 버린다', async () => {
    await store.updateProject(id, { editingPreset: 'reference-story' });
    const t = await analyze(id, { client: fakeClient([JSON.stringify({ ...story, musicMood: 'emotional' })]) });
    expect(t.musicMood).toBe('emotional');
    const client = fakeClient([JSON.stringify({ ...story, musicMood: 'polka' })]);
    expect((await analyze(id, { client })).musicMood).toBeUndefined();
    expect(client.calls[0].instructions ?? JSON.stringify(client.calls[0])).toContain('musicMood');
  });

  it('바로 만들기 결과에 기승전결이 빠지면 무엇이 빠졌는지 알려 주고 한 번 더 요청한다', async () => {
    await store.updateProject(id, { editingPreset: 'reference-story' });
    const noEnding = { ...story, segments: story.segments.slice(0, -1) };
    const client = fakeClient([JSON.stringify(noEnding), JSON.stringify(story)]);
    const t = await analyze(id, { client });
    expect(client.calls).toHaveLength(2);
    const retry = JSON.stringify(client.calls[1].input);
    expect(retry).toContain('결(resolve) 장면이 없습니다');
    expect(retry).toContain('마지막 대사 장면이 결(resolve)이 아닙니다');
    expect(t.segments.at(-1)).toMatchObject({ beat: 'resolve' });
  });

  it('asks the AI to find the story itself when there is no prompt', async () => {
    await store.updateProject(id, { prompt: '' });
    const client = fakeClient([JSON.stringify(good)]);
    await analyze(id, { client });
    expect(JSON.stringify(client.calls[0].input)).toContain('사용자 요청 없음');
  });

  it('keeps comment card, thumbnail and effects from the AI', async () => {
    const withExtras = {
      ...good,
      commentCard: { text: '여러분이라면 비밀번호를 알려줬을까요?', at: 4 },
      thumbnail: { frameTime: 7.5, line1: '몇 번을 살려줬는데', line2: '결국 [배신]' },
      segments: [{ ...good.segments[0], fx: [{ type: 'punch', at: 1 }], sfx: [{ name: 'whoosh', at: 0.5 }, { name: 'laser', at: 1 }] }, good.segments[1]],
    };
    await analyzeWith(withExtras);
    const t = (await store.loadTimeline(id))!;
    expect(t.commentCard).toEqual({ text: '여러분이라면 비밀번호를 알려줬을까요?', at: 4, dur: 3 });
    expect(t.thumbnail).toEqual({ frameTime: 7.5, text: ['몇 번을 살려줬는데', '결국 [배신]'] });
    expect((t.segments[0] as any).fx).toEqual([{ type: 'punch', at: 1 }]);
    expect((t.segments[0] as any).sfx).toEqual([{ name: 'whoosh', at: 0.5 }]);
  });

  it('drops extras the user turned off and tells the AI', async () => {
    await store.updateProject(id, { style: { perspective: 'auto', narrationShare: 'auto', emotion: 'auto', extras: { commentCard: false, sfx: false, fx: true } } });
    const client = fakeClient([JSON.stringify({ ...good, commentCard: { text: 'x', at: 1 }, segments: [{ ...good.segments[0], sfx: [{ name: 'pop', at: 1 }], fx: [{ type: 'shake', at: 1 }] }, good.segments[1]] })]);
    const t = await analyze(id, { client });
    expect(t.commentCard).toBeUndefined();
    expect((t.segments[0] as any).sfx).toBeUndefined();
    expect((t.segments[0] as any).fx).toEqual([{ type: 'shake', at: 1 }]);
    const text = JSON.stringify(client.calls[0].input);
    expect(text).toContain('댓글 카드: 쓰지 마세요');
    expect(text).toContain('효과음: 쓰지 마세요');
  });

  it('puts the channel name into the comment card instructions', async () => {
    const { saveSettings } = await import('../src/settings');
    await saveSettings({ channelName: '명장면 해부' });
    const client = fakeClient([JSON.stringify(good)]);
    await analyze(id, { client });
    expect(JSON.stringify(client.calls[0].input)).toContain('명장면 해부');
  });

  it('carries the chosen text positions into the script', async () => {
    await store.updateProject(id, { style: { perspective: 'auto', narrationShare: 'auto', emotion: 'auto', layout: { titleDy: 80 } } });
    const t = await analyze(id, { client: fakeClient([JSON.stringify(good)]) });
    expect(t.layout).toEqual({ titleDy: 80 });
  });

  it('adds the chosen perspective and narration share to the prompt', async () => {
    await store.updateProject(id, { style: { perspective: 'critique', narrationShare: 0.8, emotion: 'auto' } });
    const client = fakeClient([JSON.stringify(good)]);
    await analyze(id, { client });
    const text = JSON.stringify(client.calls[0].input);
    expect(text).toContain('해설 시각: 비평');
    expect(text).toContain('내레이션 목표 비중: 80%');
  });

  it('passes the target length to the prompt and the timeline', async () => {
    await store.updateProject(id, { targetSec: 120 });
    const client = fakeClient([JSON.stringify(good)]);
    const t = await analyze(id, { client });
    expect(JSON.stringify(client.calls[0].input)).toContain('목표 길이: 120초');
    expect(t.targetSec).toBe(120);
  });

  it('puts character names, dialogue and recent titles into the prompt', async () => {
    const other = await store.createProject({ file: join(tmpdir(), 'c.mov'), prompt: 'x', work });
    await store.updateProject(other.id, { format: 'movie-message', titles: ['지난 제목', '둘째 줄'] });
    const client = fakeClient([JSON.stringify(good)]);
    await analyze(id, { client });
    const text = JSON.stringify(client.calls[0].input);
    expect(text).toContain('백기태');
    expect(text).toContain('비밀번호는 50 71 16');
    expect(text).toContain('지난 제목 / 둘째 줄');
    expect(text).toContain('배신 장면 위주로');
  });

  it('trims breaths inside original dialogue and punches in on the next line', async () => {
    await store.saveJson(id, 'utterances.json', [{ start: 6.2, end: 7, text: '하나' }, { start: 8, end: 8.9, text: '둘' }]);
    const t = await analyze(id, { client: fakeClient([JSON.stringify(good)]) });
    expect(t.segments.map((s) => [s.id, s.src])).toEqual([['s1', [0, 6]], ['s2', [6.08, 7.12]], ['s2-2', [7.88, 9]]]);
    expect(t.segments[2].effect?.punch).toBeGreaterThan(1);
  });
  it('asks the AI to open with a line instead of a silent shot', async () => {
    const client = fakeClient([JSON.stringify(good)]);
    await analyze(id, { client });
    expect(client.calls[0].input[0].content).toContain('첫 장면(후킹)');
  });

  it('retries once on invalid output', async () => {
    const client = fakeClient(['not json', JSON.stringify(good)]);
    await analyze(id, { client });
    expect(client.calls).toHaveLength(2);
  });

  it('marks the project as error after two invalid outputs', async () => {
    const client = fakeClient(['nope', '{"format":"x"}']);
    await expect(analyze(id, { client })).rejects.toThrow();
    const p = await store.getProject(id);
    expect(p.status).toBe('error');
    expect(p.error).toContain('분석');
  });

  it('reports a missing API key', async () => {
    delete process.env.OPENAI_API_KEY;
    await expect(analyze(id)).rejects.toThrow('OPENAI_API_KEY가 설정되지 않았어요');
    expect((await store.getProject(id)).error).toBe('OPENAI_API_KEY가 설정되지 않았어요');
  });

  it('records token cost', async () => {
    await analyze(id, { client: fakeClient([JSON.stringify(good)]) });
    // 20k input * 0.75 + 2k output * 4.5 per 1M
    expect((await store.getProject(id)).costUsd).toBeCloseTo(0.024);
  });
});
