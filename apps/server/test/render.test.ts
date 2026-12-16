import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Timeline } from '@cutlab/core';
import { preprocess } from '../src/media/preprocess';
import { render } from '../src/render/render';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

describe('render', () => {
  it('renders a 1080x1920 mp4 whose length matches the timeline', async () => {
    useTempHome();
    const p = await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work });
    const pre = await preprocess(p.id);
    const t: Timeline = {
      version: 2,
      format: 'story-recap',
      title: ['렌더 [테스트]', '둘째 줄'],
      workTitle: '테스트 작품',
      source: { width: pre.crop[2], height: pre.crop[3], duration: pre.duration, crop: pre.crop },
      segments: [
        { id: 's1', type: 'narrate', src: [0, 2], narration: '짧은 내레이션', caption: 'auto' },
        { id: 's2', type: 'dialogue', src: [2, 3] },
        { id: 's3', type: 'freeze', src: 3, dur: 1 },
      ],
      confirmed: true,
      overrides: [],
    };
    await store.saveTimeline(p.id, t);
    const out = await render(p.id);
    expect(out).toBe(join(store.projectDir(p.id), 'output.mp4'));
    const info = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', out]).toString();
    const j = JSON.parse(info);
    expect(j.streams[0].width).toBe(1080);
    expect(j.streams[0].height).toBe(1920);
    expect(Number(j.format.duration)).toBeGreaterThan(3.8);
    expect(Number(j.format.duration)).toBeLessThan(4.3);
    expect((await store.getProject(p.id)).status).toBe('done');

    // CapCut용: 자막 없는 영상 + SRT
    const clean = await render(p.id, { clean: true });
    expect(clean).toBe(join(store.projectDir(p.id), 'output-clean.mp4'));
    const cj = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', clean]).toString());
    expect(cj.streams[0].height).toBe(1920);
    expect(Math.abs(Number(cj.format.duration) - Number(j.format.duration))).toBeLessThan(0.1);
    const srt = readFileSync(join(store.projectDir(p.id), 'subtitles.srt'), 'utf8');
    expect(srt).toContain('1\n00:00:00,000 --> ');
    expect(srt).toContain('짧은 내레이션');
    expect(existsSync(out)).toBe(true);
    // 다시 렌더링하면 예전 CapCut용 파일은 지워진다.
    await render(p.id);
    expect(existsSync(clean)).toBe(false);
  }, 600000);

  it('re-renders after a new narration audio file is added', async () => {
    useTempHome();
    const p = await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work });
    const pre = await preprocess(p.id);
    const t: Timeline = {
      version: 2, format: 'movie-message', title: ['다시', '[렌더]'], workTitle: 'W',
      source: { width: pre.crop[2], height: pre.crop[3], duration: pre.duration, crop: pre.crop },
      segments: [{ id: 's1', type: 'narrate', src: [0, 2], narration: '첫 문장' }],
      confirmed: true, overrides: [],
    };
    await store.saveTimeline(p.id, t);
    await render(p.id);
    const dir = store.projectDir(p.id);
    mkdirSync(join(dir, 'audio'), { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=1.5', join(dir, 'audio', 's1-new.mp3')]);
    await store.saveTimeline(p.id, { ...t, segments: [{ ...t.segments[0], audio: { file: 'audio/s1-new.mp3', durationMs: 1500, textHash: 'n' } } as any] });
    const out = await render(p.id);
    const vol = execFileSync('ffmpeg', ['-i', out, '-af', 'volumedetect', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
    expect((await store.getProject(p.id)).status).toBe('done');
  }, 600000);
});
