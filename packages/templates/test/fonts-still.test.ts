import { describe, expect, it } from 'vitest';
import { copyFileSync, existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Timeline } from '@cutlab/core';
import { renderStillFrame } from '../src/node';
import { makeLetterboxClip } from './fixtures';

const t = (titleFont: string, subtitleFont: string, extra: Record<string, unknown> = {}): Timeline => ({
  version: 2, format: 'story-recap', title: ['글꼴 시험', '[강조] 확인'], workTitle: '작품',
  source: { width: 1920, height: 770, duration: 12, crop: [0, 155, 1920, 770] },
  segments: [{ id: 'd1', type: 'dialogue', src: [0, 4], caption: '대사 자막 글꼴' }],
  layout: { titleFont: titleFont as any, subtitleFont: subtitleFont as any, ...extra },
  confirmed: false, overrides: [],
});

describe('extra fonts in the render', () => {
  it('renders with a picked title and subtitle font (different pixels from the defaults)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cutlab-fonts-'));
    copyFileSync(makeLetterboxClip(12), join(dir, 'proxy.mp4'));
    const render = async (name: string, tl: Timeline) => {
      const out = join(dir, name);
      await renderStillFrame({ props: { timeline: tl, videoSrc: 'proxy.mp4', audioSrcs: {}, subtitles: [{ start: 0, end: 4, text: '대사 자막 글꼴', kind: 'dialogue' }] }, frame: 10, output: out, publicDir: dir });
      return out;
    };
    const a = await render('default.png', t('Black Han Sans', 'Pretendard'));
    const b = await render('picked.png', t('Nanum Pen Script', 'Gowun Batang'));
    expect(existsSync(a) && existsSync(b)).toBe(true);
    const c = await render('accent.png', t('Black Han Sans', 'Pretendard', { accentFont: 'Gaegu', accentSize: 140 }));
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(a).equals(readFileSync(b))).toBe(false);
    expect(readFileSync(a).equals(readFileSync(c))).toBe(false);
  }, 180000);
});
