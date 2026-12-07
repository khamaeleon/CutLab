import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseCropdetect, parseScenes, preprocess, validateClip } from '../src/media/preprocess';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

describe('parsers', () => {
  it('picks the most common crop', () => {
    const lines = [
      ...Array(591).fill('[Parsed_cropdetect_0] x1:0 crop=1920:770:0:154'),
      ...Array(2).fill('[Parsed_cropdetect_0] x1:0 crop=1920:768:0:154'),
    ].join('\n');
    expect(parseCropdetect(lines)).toEqual([0, 154, 1920, 770]);
  });
  it('returns null without crop lines', () => expect(parseCropdetect('nothing')).toBeNull());
  it('reads scene cut times', () => {
    expect(parseScenes('[Parsed_showinfo_1] n:0 pts:297 pts_time:9.91667 duration:1')).toEqual([9.91667]);
  });
});

describe('validateClip', () => {
  it('rejects short clips', () => expect(validateClip({ duration: 9 })).toBe('10초 이상 클립을 올려 주세요'));
  it('rejects long clips', () => expect(validateClip({ duration: 601 })).toBe('10분 이하 클립을 올려 주세요'));
  it('accepts normal clips', () => expect(validateClip({ duration: 60 })).toBeNull());
});

describe('preprocess', () => {
  it('crops letterbox, extracts keyframes, proxy and audio', async () => {
    useTempHome();
    const p = await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work });
    const r = await preprocess(p.id);
    expect(r.crop[3]).toBeLessThan(1080);
    expect(r.crop[3]).toBeGreaterThan(700);
    expect(r.keyframes.length).toBeGreaterThanOrEqual(6);
    expect(existsSync(r.proxy)).toBe(true);
    expect(existsSync(r.audio!)).toBe(true);
    expect(r.duration).toBeCloseTo(12, 0);
  }, 120000);
});

describe('preprocess without audio', () => {
  it('skips audio and records an empty transcript', async () => {
    useTempHome();
    const silent = join(tmpdir(), 'cutlab-noaudio.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=11', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', silent]);
    const p = await store.createProject({ file: silent, prompt: 'x', work });
    const r = await preprocess(p.id);
    expect(r.audio).toBeNull();
    expect(await store.loadJson(p.id, 'utterances.json')).toEqual([]);
  }, 120000);
});
