import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/** 레터박스가 있는 테스트 클립(1920×1080, 위아래 검은 띠, 사인파 소리)을 만든다. */
export function makeLetterboxClip(seconds = 12, name = 'cutlab-fixture.mp4'): string {
  const dir = join(tmpdir(), 'cutlab-fixtures');
  mkdirSync(dir, { recursive: true });
  const out = join(dir, `${seconds}-${name}`);
  if (existsSync(out)) return out;
  execFileSync('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'lavfi', '-i', `testsrc2=size=1920x770:rate=30:duration=${seconds}`,
    '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`,
    '-vf', 'pad=1920:1080:0:155:black',
    '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', out,
  ]);
  return out;
}
