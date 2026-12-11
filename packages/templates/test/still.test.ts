import { describe, expect, it, beforeAll } from 'vitest';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Timeline } from '@cutlab/core';
import { renderStillFrame, renderThumbnail } from '../src/node';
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

  it('renders the comment card, effects and an emphasized subtitle without errors', async () => {
    const out = join(publicDir, 'extras.png');
    const t = { ...timeline('story-recap'), commentCard: { text: '여러분이라면 어떻게 했을까요?', at: 0, dur: 3 } };
    (t.segments[0] as any).fx = [{ type: 'flash', at: 0.4 }];
    await renderStillFrame({
      props: { timeline: t, videoSrc: 'proxy.mp4', audioSrcs: {}, subtitles: [{ start: 0, end: 4, text: '결국 [배신]했죠' }], channel: { name: '명장면 해부' } },
      frame: 30,
      output: out,
      publicDir,
    });
    expect(existsSync(out)).toBe(true);
  }, 240000);

  it('paints the chosen background colour and moves the video', async () => {
    const out = join(publicDir, 'layout.png');
    const t = { ...timeline('story-recap'), layout: { background: '#ffffff', videoDy: 300 } };
    await renderStillFrame({ props: { timeline: t, videoSrc: 'proxy.mp4', audioSrcs: {}, subtitles: [] }, frame: 30, output: out, publicDir });
    // 맨 위 왼쪽 구석(영상·글자 없는 곳)은 흰색, 원래 영상 시작 위치(y=400)는 이제 배경
    const px = (y: number) => execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', `crop=1:1:5:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).toJSON().data;
    expect(px(5)).toEqual([255, 255, 255]);
    expect(px(400)).toEqual([255, 255, 255]);
  }, 240000);

  it('shows a different part of the scene when the focus moves', async () => {
    const shot = async (focusX: number, name: string) => {
      const out = join(publicDir, name);
      const t = { ...timeline('story-recap'), layout: { focusX } };
      await renderStillFrame({ props: { timeline: t, videoSrc: 'proxy.mp4', audioSrcs: {}, subtitles: [] }, frame: 30, output: out, publicDir });
      return execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-vf', 'crop=1:1:540:900', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).toJSON().data;
    };
    expect(await shot(0, 'f0.png')).not.toEqual(await shot(1, 'f1.png'));
  }, 240000);

  it('renders a 1080x1920 thumbnail from a frame image', async () => {
    const img = join(publicDir, 'thumb-frame.jpg');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '2', '-i', join(publicDir, 'proxy.mp4'), '-frames:v', '1', img]);
    const out = join(publicDir, 'thumb.png');
    await renderThumbnail({ props: { image: 'thumb-frame.jpg', text: ['몇 번을 살려줬는데', '결국 [배신]'], format: 'story-recap', channelName: '명장면 해부' }, output: out, publicDir });
    const dims = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out]).toString().trim();
    expect(dims).toBe('1080,1920');
  }, 240000);
});
