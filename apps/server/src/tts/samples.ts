import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { EMOTIONS, type Emotion } from '@cutlab/core';
import { loadConfig } from '../config';
import type { VoiceProvider } from './types';

const SAMPLE = '안녕하세요. 오늘 소개할 장면은, 아무도 예상하지 못한 반전이 숨어 있는 명장면입니다.';
const pending = new Map<string, Promise<string>>();

/** 목소리 미리듣기 파일. 처음 한 번만 만들고 이후엔 저장된 파일을 쓴다. */
export function voiceSample(voice: string, emotion: Emotion, provider: VoiceProvider): Promise<string> {
  const dir = join(loadConfig().home, 'voice-samples');
  const file = join(dir, `${voice.replace(/[^A-Za-z0-9_-]/g, '_')}-${emotion}.mp3`);
  if (existsSync(file)) return Promise.resolve(file);
  let p = pending.get(file);
  if (!p) {
    p = (async () => {
      await mkdir(dir, { recursive: true });
      await provider.synthesize(SAMPLE, { voice, instructions: `한국어 내레이터. ${EMOTIONS[emotion].instruction}`, emotion, outFile: file });
      return file;
    })().finally(() => pending.delete(file));
    pending.set(file, p);
  }
  return p;
}
