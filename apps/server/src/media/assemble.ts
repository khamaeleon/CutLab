import { execa } from 'execa';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { targetLabel } from '@cutlab/core';
import * as library from '../library';
import * as store from '../store';
import { probe } from './probe';

export type Clip = { libraryId: string; start: number; end: number };

const mmss = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m}분${s ? ` ${s}초` : ''}` : `${s}초`;
};

/** 선택 구간 검사. 문제가 없으면 null. */
export function validateClips(clips: Clip[], items: library.LibraryItem[], targetSec: number): string | null {
  if (!clips.length) return '사용할 클립을 하나 이상 골라 주세요';
  let total = 0;
  for (const c of clips) {
    const it = items.find((x) => x.id === c.libraryId);
    if (!it) return '라이브러리에서 클립을 찾을 수 없어요';
    if (!it.file || (it.status !== 'ready' && it.status !== 'processing')) return `아직 준비되지 않은 클립이 있어요 (${it.title})`;
    if (!(c.end > c.start)) return `구간의 끝이 시작보다 앞이에요 (${it.title})`;
    if (c.start < 0 || c.end > it.duration + 0.5) return `구간이 영상 길이를 벗어났어요 (${it.title})`;
    total += c.end - c.start;
  }
  if (total < 10) return '선택한 구간이 너무 짧아요. 10초 이상 골라 주세요';
  if (total > 600) return `선택한 구간이 10분을 넘어요 (${mmss(total)}). 구간을 줄여 주세요`;
  const need = Math.ceil(targetSec * 0.8);
  if (total < need) {
    return `선택한 구간(${mmss(total)})이 목표 길이(${targetLabel(targetSec)})보다 너무 짧아요. ${need}초 이상 고르거나 더 짧은 길이를 골라 주세요`;
  }
  return null;
}

/** 선택 구간을 잘라 1280×720(레터박스 유지)·30fps·스테레오로 맞춘 뒤 이어붙여 프로젝트 source.mp4를 만든다. */
export async function assemble(id: string): Promise<string> {
  const p = await store.getProject(id);
  const dir = store.projectDir(id);
  const parts = join(dir, 'parts');
  await mkdir(parts, { recursive: true });
  const list: string[] = [];
  for (const [i, c] of (p.clips ?? []).entries()) {
    const it = await library.getItem(c.libraryId);
    const src = join(library.libraryDir(it.id), it.file!);
    const meta = await probe(src);
    const out = join(parts, `part${i}.mp4`);
    const vf = 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30';
    const dur = c.end - c.start;
    const args = ['-v', 'error', '-y', '-ss', String(c.start), '-i', src];
    if (!meta.hasAudio) args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
    args.push('-vf', vf, '-map', '0:v:0', '-map', meta.hasAudio ? '0:a:0' : '1:a:0');
    // 소리가 영상보다 짧아도 영상 길이를 지키도록 소리를 무음으로 채우고, 길이는 -t로 정한다.
    if (meta.hasAudio) args.push('-af', 'apad');
    args.push('-t', String(dur));
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '192k', out);
    await execa('ffmpeg', args);
    const got = (await probe(out)).duration;
    if (!(got >= dur * 0.9)) throw new Error(`클립 구간을 자르지 못했어요 (${it.title} ${c.start}~${c.end}초, ${got.toFixed(1)}초만 나옴)`);
    list.push(`file '${out.replace(/'/g, "'\\''")}'`);
  }
  const listFile = join(parts, 'list.txt');
  await writeFile(listFile, list.join('\n'));
  const source = join(dir, 'source.mp4');
  const tmp = join(dir, 'source.tmp.mp4');
  await execa('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', '-movflags', '+faststart', tmp]);
  await rename(tmp, source); // 중간에 꺼져도 반쯤 만든 파일을 완성본으로 착각하지 않게
  await rm(parts, { recursive: true, force: true });
  return source;
}
