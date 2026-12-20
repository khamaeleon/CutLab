import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { execa } from 'execa';
import { SFX_NAMES, type SfxName } from '@cutlab/core';
import { baseHome, loadConfig } from './config';

export const sfxDir = () => join(baseHome(), 'sfx');

/** ffmpeg로 직접 합성하는 효과음(외부 음원 없음 → 저작권 문제 없음). [입력 소스, 후처리 필터] */
const RECIPES: Record<SfxName, [string, string]> = {
  whoosh: ['anoisesrc=d=0.55:c=pink:a=0.7', 'bandpass=f=1100:w=1.2,volume=14dB,afade=t=in:d=0.25,afade=t=out:st=0.25:d=0.3'],
  swish: ['anoisesrc=d=0.3:c=white:a=0.5', 'highpass=f=2500,afade=t=in:d=0.08,afade=t=out:st=0.1:d=0.2'],
  pop: ["aevalsrc='0.8*sin(2*PI*(700-2400*t)*t)*exp(-28*t)':d=0.18", 'anull'],
  ding: ["aevalsrc='0.55*sin(2*PI*1320*t)*exp(-4*t)+0.25*sin(2*PI*2640*t)*exp(-6*t)':d=1.2", 'anull'],
  click: ["aevalsrc='0.9*sin(2*PI*1900*t)*exp(-110*t)':d=0.15", 'anull'],
  tick: ["aevalsrc='0.7*sin(2*PI*3400*t)*exp(-180*t)':d=0.15", 'anull'],
  boom: ["aevalsrc='0.95*sin(2*PI*(90-50*t)*t)*exp(-2.6*t)':d=1.3", 'lowpass=f=300'],
  rise: ["aevalsrc='0.45*sin(2*PI*(220+700*t*t)*t)*min(1\\,t*3)':d=1.0", 'afade=t=out:st=0.85:d=0.15'],
  // 순위 발표: 짧은 저음 「둥」 위에 도(C6) → 솔·도(G6·C7)로 올라가는 밝은 차임 「띠링!」
  reveal: ["aevalsrc='0.32*sin(2*PI*1047*t)*exp(-10*t) + gte(t\\,0.09)*(0.38*sin(2*PI*1568*(t-0.09))*exp(-4.5*(t-0.09)) + 0.18*sin(2*PI*2093*(t-0.09))*exp(-5.5*(t-0.09)) + 0.08*sin(2*PI*3136*(t-0.09))*exp(-7*(t-0.09))) + 0.45*sin(2*PI*110*t)*exp(-16*t)':d=1.1", 'afade=t=out:st=0.95:d=0.15'],
};

let pending: Promise<void> | null = null;

export function ensureSfx(): Promise<void> {
  pending ??= (async () => {
    await mkdir(sfxDir(), { recursive: true });
    for (const name of SFX_NAMES) {
      const out = join(sfxDir(), `${name}.wav`);
      if (existsSync(out)) continue;
      const [src, af] = RECIPES[name];
      await execa('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', src, '-af', `${af},aformat=sample_rates=48000:channel_layouts=stereo`, out]);
    }
  })().finally(() => {
    pending = null;
  });
  return pending;
}
