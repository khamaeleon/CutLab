import { createReadStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execa } from 'execa';
import { join } from 'node:path';
import OpenAI from 'openai';
import type { Utterance } from '@cutlab/core';
import { loadConfig, NO_KEY_MESSAGE } from '../config';
import { PER_MINUTE } from '../cost';
import * as store from '../store';

type TranscriptionClient = {
  audio: { transcriptions: { create: (args: any) => Promise<any> } };
};

export function openaiClient(): OpenAI {
  const key = loadConfig().openaiKey;
  if (!key) throw new Error(NO_KEY_MESSAGE);
  return new OpenAI({ apiKey: key });
}

/**
 * 원본 대사를 문장 단위 타임스탬프와 함께 받아 적는다.
 * 기본 모델 whisper-1: segment 타임스탬프(verbose_json)를 지원한다.
 * 오디오는 16kHz mono 48kbps라 10분이어도 25MB 한도보다 훨씬 작다.
 */
export async function transcribe(id: string, deps: { client?: TranscriptionClient } = {}): Promise<Utterance[]> {
  const client = deps.client ?? openaiClient();
  const cfg = loadConfig();
  const res = await client.audio.transcriptions.create({
    file: createReadStream(join(store.projectDir(id), 'audio.mp3')),
    model: cfg.sttModel,
    response_format: 'verbose_json',
    timestamp_granularities: ['segment'],
  });
  const lang: string | undefined = res.language;
  const utterances: Utterance[] = (res.segments ?? [])
    .map((s: any) => ({ start: Number(s.start), end: Number(s.end), text: String(s.text).trim(), lang }))
    .filter((u: Utterance) => u.text.length > 0);
  await store.saveJson(id, 'utterances.json', utterances);
  await store.addCost(id, (Number(res.duration ?? 0) / 60) * PER_MINUTE.stt);
  return utterances;
}

/** 긴 원본도 API 파일 크기 제한 안에서 시간표시를 유지하며 인식한다. */
export async function transcribeLong(id: string): Promise<Utterance[]> {
  const pre = await store.loadJson<{ duration: number }>(id, 'preprocess.json');
  if (!pre || pre.duration <= 600) return transcribe(id);
  const client = openaiClient();
  const dir = await mkdtemp(join(tmpdir(), 'cutlab-stt-'));
  const lines: Utterance[] = [];
  try {
    for (let offset = 0; offset < pre.duration; offset += 480) {
      const file = join(dir, 'chunk.mp3');
      await execa('ffmpeg', ['-v', 'error', '-y', '-ss', String(offset), '-i', join(store.projectDir(id), 'audio.mp3'), '-t', String(Math.min(480, pre.duration - offset)), '-ac', '1', '-ar', '16000', '-b:a', '48k', file]);
      const res = await client.audio.transcriptions.create({ file: createReadStream(file), model: loadConfig().sttModel, response_format: 'verbose_json', timestamp_granularities: ['segment'] });
      for (const s of res.segments ?? []) {
        const text = String(s.text).trim();
        if (text) lines.push({ start: offset + Number(s.start), end: offset + Number(s.end), text, lang: res.language });
      }
      await store.addCost(id, (Number(res.duration ?? 0) / 60) * PER_MINUTE.stt);
    }
    await store.saveJson(id, 'utterances.json', lines);
    return lines;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
