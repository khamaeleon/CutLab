import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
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
    expect(existsSync(r.audio)).toBe(true);
    expect(r.duration).toBeCloseTo(12, 0);
  }, 120000);
});
