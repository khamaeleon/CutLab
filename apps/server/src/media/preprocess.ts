import { execa } from 'execa';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { AUDIO_LEVELS, type Rect } from '@cutlab/core';
import * as store from '../store';
import { probe } from './probe';

export type Preprocessed = {
  crop: Rect;
  cuts: number[];
  keyframes: Array<{ t: number; file: string }>;
  proxy: string;
  audio: string | null;
  duration: number;
  width: number;
  height: number;
};

export function parseCropdetect(stderr: string): Rect | null {
  const counts = new Map<string, number>();
  for (const m of stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)) counts.set(m[0], (counts.get(m[0]) ?? 0) + 1);
  if (!counts.size) return null;
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const [w, h, x, y] = best.slice(5).split(':').map(Number);
  return [x, y, w, h];
}

export function parseScenes(stderr: string): number[] {
  return [...stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
}

export function validateClip(meta: { duration: number }): string | null {
  if (meta.duration < 10) return '10초 이상 클립을 올려 주세요';
  if (meta.duration > 600) return '10분 이하 클립을 올려 주세요';
  return null;
}

const even = (n: number) => Math.floor(n / 2) * 2;

/** 키프레임 시각: 2초 간격 + 컷 직후 0.2초, 중복 제거 후 최대 max개로 고르게 줄임. */
export function keyframeTimes(duration: number, cuts: number[], max = 60): number[] {
  const ts = new Set<number>();
  for (let t = 0.5; t < duration; t += 2) ts.add(Math.round(t * 10) / 10);
  for (const c of cuts) if (c + 0.2 < duration) ts.add(Math.round((c + 0.2) * 10) / 10);
  const sorted = [...ts].sort((a, b) => a - b);
  if (sorted.length <= max) return sorted;
  return Array.from({ length: max }, (_, i) => sorted[Math.floor((i * sorted.length) / max)]);
}

export async function preprocess(id: string): Promise<Preprocessed> {
  const p = await store.getProject(id);
  const dir = store.projectDir(id);
  const src = join(dir, p.sourceFile);
  const meta = await probe(src);

  const cd = await execa('ffmpeg', ['-hide_banner', '-i', src, '-vf', 'fps=2,cropdetect=24:2:0', '-f', 'null', '-'], {
    reject: false,
  });
  let crop = parseCropdetect(cd.stderr) ?? [0, 0, meta.width, meta.height];
  crop = [even(crop[0]), even(crop[1]), even(crop[2]), even(crop[3])];
  if (crop[2] < meta.width * 0.5 || crop[3] < meta.height * 0.3) crop = [0, 0, meta.width, meta.height];

  const proxy = join(dir, 'proxy.mp4');
  await execa('ffmpeg', [
    '-v', 'error', '-y', '-i', src,
    '-vf', `crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]},scale=1280:-2,fps=30`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p',
    // 원본 대사 크기를 내레이션(같은 목표 라우드니스)과 맞춘다.
    '-af', `loudnorm=I=${AUDIO_LEVELS.targetLufs}:TP=-1.5:LRA=11`,
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', proxy,
  ]);

  let audio: string | null = null;
  if (meta.hasAudio) {
    audio = join(dir, 'audio.mp3');
    await execa('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', audio]);
  } else {
    // 소리가 없는 클립: 대사 인식을 건너뛰고 내레이션만으로 만든다.
    await store.saveJson(id, 'utterances.json', []);
  }

  const sc = await execa('ffmpeg', ['-hide_banner', '-i', proxy, '-vf', "select='gt(scene,0.3)',showinfo", '-f', 'null', '-'], {
    reject: false,
  });
  const cuts = parseScenes(sc.stderr);

  const kdir = join(dir, 'keyframes');
  await mkdir(kdir, { recursive: true });
  const keyframes: Preprocessed['keyframes'] = [];
  for (const t of keyframeTimes(meta.duration, cuts)) {
    const file = join(kdir, `k_${t.toFixed(1)}.jpg`);
    await execa('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', proxy, '-frames:v', '1', '-vf', 'scale=768:-2', '-q:v', '4', file]);
    keyframes.push({ t, file });
  }

  const result: Preprocessed = {
    crop, cuts, keyframes, proxy, audio, duration: meta.duration, width: meta.width, height: meta.height,
  };
  await store.saveJson(id, 'preprocess.json', result);
  return result;
}
