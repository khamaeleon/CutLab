import { describe, expect, it, beforeAll } from 'vitest';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Timeline } from '@cutlab/core';
import { renderStillFrame } from '../src/node';
import { makeLetterboxClip } from './fixtures';

const timeline = (format: Timeline['format']): Timeline => ({
  version: 2,
  format,
  title: ['현실이 버거울수록', '동심을 잃지 말아야 하는 [이유]'],
  workTitle: '테스트 작품',
  source: { width: 1920, height: 770, duration: 12, crop: [0, 155, 1920, 770] },
  segments: [
    { id: 'n1', type: 'narrate', src: [0, 4], narration: '첫 번째 내레이션입니다.', caption: 'auto' },
    { id: 'd1', type: 'dialogue', src: [4, 6], caption: '대사 자막' },
    { id: 'f1', type: 'freeze', src: 6, dur: 2, effect: { zoomTo: [600, 100, 700, 415] }, narration: '정지 화면' },
  ],
  confirmed: false,
  overrides: [],
});

describe('renderStillFrame', () => {
  let publicDir = '';
  beforeAll(() => {
    publicDir = mkdtempSync(join(tmpdir(), 'cutlab-pub-'));
    mkdirSync(publicDir, { recursive: true });
    copyFileSync(makeLetterboxClip(12), join(publicDir, 'proxy.mp4'));
  });

  for (const format of ['story-recap', 'movie-message'] as const) {
    it(`renders a 1080x1920 frame for ${format}`, async () => {
      const out = join(publicDir, `${format}.png`);
      await renderStillFrame({
        props: { timeline: timeline(format), videoSrc: 'proxy.mp4', audioSrcs: {}, subtitles: [{ start: 0, end: 4, text: '첫 번째 내레이션입니다.' }] },
        frame: 15,
        output: out,
        publicDir,
      });
      expect(existsSync(out)).toBe(true);
      const dims = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out]).toString().trim();
      expect(dims).toBe('1080,1920');
    }, 240000);
  }
});
