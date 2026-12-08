import { beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { assemble, validateClips } from '../src/media/assemble';
import { probe } from '../src/media/probe';
import * as library from '../src/library';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

function make720(seconds: number): string {
  const out = join(tmpdir(), `cutlab-720-${seconds}.mp4`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=1280x720:rate=24:duration=${seconds}`, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', out]);
  return out; // 소리 없는 클립
}

const item = (over: Partial<library.LibraryItem>): library.LibraryItem => ({
  id: 'a', createdAt: '', kind: 'upload', title: 't', file: 'source.mp4', duration: 3600, width: 1920, height: 1080, status: 'ready', ...over,
});

describe('validateClips', () => {
  it('rejects more than ten minutes in total', () => {
    expect(validateClips([{ libraryId: 'a', start: 0, end: 723 }], [item({})], 60)).toBe('선택한 구간이 10분을 넘어요 (12분 3초). 구간을 줄여 주세요');
  });
  it('rejects totals much shorter than the target', () => {
    expect(validateClips([{ libraryId: 'a', start: 0, end: 50 }], [item({})], 120)).toBe(
      '선택한 구간(50초)이 목표 길이(2분)보다 너무 짧아요. 96초 이상 고르거나 더 짧은 길이를 골라 주세요',
    );
  });
  it('rejects unknown, unfinished or out-of-range clips', () => {
    expect(validateClips([{ libraryId: 'zz', start: 0, end: 60 }], [item({})], 60)).toBe('라이브러리에서 클립을 찾을 수 없어요');
    expect(validateClips([{ libraryId: 'a', start: 0, end: 60 }], [item({ status: 'downloading' })], 60)).toBe('아직 준비되지 않은 클립이 있어요 (t)');
    expect(validateClips([{ libraryId: 'a', start: 10, end: 5 }], [item({})], 60)).toBe('구간의 끝이 시작보다 앞이에요 (t)');
  });
  it('accepts a valid selection', () => {
    expect(validateClips([{ libraryId: 'a', start: 100, end: 160 }], [item({})], 60)).toBeNull();
  });
});

describe('assemble', () => {
  beforeEach(() => useTempHome());
  it('cuts and joins ranges from clips with different sizes and audio', async () => {
    const a = await library.addUpload(makeLetterboxClip(12), 'a.mp4');
    const b = await library.addUpload(make720(10), 'b.mp4');
    const p = await store.createProject({
      clips: [{ libraryId: a.id, start: 0, end: 6 }, { libraryId: b.id, start: 2, end: 9 }],
      prompt: '', work, targetSec: 60,
    });
    const out = await assemble(p.id);
    const meta = await probe(out);
    expect(meta.width).toBe(1280);
    expect(meta.height).toBe(720);
    expect(meta.duration).toBeGreaterThan(12.5);
    expect(meta.duration).toBeLessThan(13.6);
    expect(meta.hasAudio).toBe(true);
  }, 180000);
});
