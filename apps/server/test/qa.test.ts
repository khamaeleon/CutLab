import { beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import { measure } from '../src/qa/measure';
import { runQa } from '../src/qa';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

/** 0~3초 검은 화면+무음, 3~6초 컬러+사인파. */
function badClip(): string {
  const dir = join(tmpdir(), 'cutlab-fixtures');
  mkdirSync(dir, { recursive: true });
  const out = join(dir, 'qa-bad.mp4');
  if (existsSync(out)) return out;
  execFileSync('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=black:s=360x640:r=30:d=3',
    '-f', 'lavfi', '-i', 'testsrc2=s=360x640:r=30:d=3',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=3',
    '-f', 'lavfi', '-i', 'sine=f=440:d=3:r=48000',
    '-filter_complex', '[0:v][2:a][1:v][3:a]concat=n=2:v=1:a=1[v][a]',
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', out,
  ]);
  return out;
}

const tl = (): Timeline => ({
  version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: 'w',
  source: { width: 1920, height: 770, duration: 12, crop: [0, 155, 1920, 770] },
  segments: [{ id: 's1', type: 'narrate', src: [0, 6], narration: '그는 결국 배신했죠', caption: 'auto' }],
  confirmed: true, overrides: [],
});

function fakeClient(answers: Array<string | Error>) {
  const calls: any[] = [];
  return {
    calls,
    responses: {
      create: async (args: any) => {
        calls.push(args);
        const a = answers.shift();
        if (a instanceof Error) throw a;
        return { output_text: a, usage: { input_tokens: 100, output_tokens: 10 } };
      },
    },
  };
}

describe('measure', () => {
  it('finds black frames, long silence and loudness', async () => {
    const m = await measure(badClip());
    expect(m.black.length).toBe(1);
    expect(m.black[0][0]).toBeLessThan(0.2);
    expect(m.black[0][1]).toBeGreaterThan(2.5);
    expect(m.silence.length).toBe(1);
    expect(m.silence[0][1]).toBeGreaterThan(2.5);
    expect(typeof m.lufs).toBe('number');
    expect(typeof m.truePeak).toBe('number');
  }, 60000);
});

describe('runQa', () => {
  let id = '';
  beforeEach(async () => {
    useTempHome();
    id = (await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work })).id;
    await store.saveTimeline(id, tl());
    execFileSync('cp', [badClip(), join(store.projectDir(id), 'output.mp4')]);
  });

  it('combines measurements with AI checks and saves qa.json', async () => {
    const client = fakeClient([
      JSON.stringify({ issues: [{ at: 4, message: '자막이 얼굴을 가려요' }] }),
      JSON.stringify({ issues: [{ segment: 's1', message: '배신했다는 근거가 대사에 없어요' }] }),
    ]);
    const r = await runQa(id, { client });
    const kinds = r.issues.map((i) => i.kind);
    expect(kinds).toEqual(expect.arrayContaining(['black', 'silence', 'visual', 'facts']));
    expect(r.issues.every((i) => i.severity === 'warn' || i.severity === 'info')).toBe(true);
    expect(store.projectDir(id)).toBeTruthy();
    expect(existsSync(join(store.projectDir(id), 'qa.json'))).toBe(true);
    const imgs = JSON.stringify(client.calls[0].input).match(/input_image/g) ?? [];
    expect(imgs.length).toBeGreaterThan(0);
    expect(imgs.length).toBeLessThanOrEqual(21);
    expect((await store.getProject(id)).costUsd).toBeGreaterThan(0);
  }, 60000);

  it('장면이 바뀌면서 대사가 잘리는 곳을 알려 준다', async () => {
    await store.saveTimeline(id, { ...tl(), segments: [...tl().segments, { id: 's2', type: 'dialogue', src: [7, 10] }] });
    await store.saveJson(id, 'utterances.json', [{ start: 9, end: 11, text: '선생님 학생을 치면 안 되죠.' }]);
    const r = await runQa(id, { client: fakeClient([JSON.stringify({ issues: [] }), JSON.stringify({ issues: [] })]) });
    expect(r.issues.filter((i) => i.kind === 'cut')).toEqual([{ kind: 'cut', severity: 'warn', at: 9, segment: 's2', message: '9.0초 장면이 바뀌면서 대사 「선생님 학생을 치면 안 되죠.」가 잘려요' }]);
  }, 60000);

  it('still saves a report when the AI checks fail', async () => {
    const r = await runQa(id, { client: fakeClient([new Error('rate limit'), 'not json']) });
    expect(r.issues.filter((i) => i.kind === 'ai-error').length).toBe(2);
    expect(r.issues.some((i) => i.kind === 'black')).toBe(true);
  }, 60000);
});

describe('qa route', () => {
  beforeEach(() => useTempHome());
  it('needs a rendered video', async () => {
    const p = await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work });
    await store.updateProject(p.id, { status: 'done' });
    const app = buildApp({ runPipeline: async () => undefined, render: async () => '', qa: { client: fakeClient([]) as any } });
    expect((await app.inject({ method: 'POST', url: `/api/projects/${p.id}/qa` })).statusCode).toBe(409);
  });
});
