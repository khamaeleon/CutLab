import { dropHallucinations } from '@cutlab/core';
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

/** 한 번에 다시 받아 적는 구간 수 상한(비용 보호) */
const MAX_RECOVER = 30;

/**
 * 지어낸 인식 결과(조용한 구간·음악 밑에서 흔함)를 빼고, 그 자리를 짧게 잘라 한 번 더 받아 적는다.
 * 긴 파일에서 놓친 실제 대사가 짧은 구간만 따로 주면 대부분 제대로 나온다. 다시 받아도 지어낸 것이면 버린다.
 */
export async function cleanAndRecover(id: string, raw: Utterance[], client: TranscriptionClient): Promise<Utterance[]> {
  const clean = dropHallucinations(raw);
  const kept = new Set(clean);
  const dropped = raw.filter((u) => !kept.has(u)).slice(0, MAX_RECOVER);
  if (!dropped.length) return clean;
  const dir = await mkdtemp(join(tmpdir(), 'cutlab-stt-fix-'));
  const recovered: Utterance[] = [];
  try {
    for (const [i, u] of dropped.entries()) {
      const file = join(dir, `gap-${i}.mp3`);
      const from = Math.max(0, u.start - 0.3);
      try {
        await execa('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-i', join(store.projectDir(id), 'audio.mp3'), '-t', String(u.end - from + 0.3), '-ac', '1', '-ar', '16000', '-b:a', '48k', file]);
        const res = await client.audio.transcriptions.create({ file: createReadStream(file), model: loadConfig().sttModel, response_format: 'verbose_json', timestamp_granularities: ['segment'], ...(u.lang === 'korean' || !u.lang ? { language: 'ko' } : {}) });
        for (const sgm of res.segments ?? []) {
          const text = String(sgm.text).trim();
          if (text) recovered.push({ start: from + Number(sgm.start), end: from + Number(sgm.end), text, lang: res.language ?? u.lang });
        }
        await store.addCost(id, (Number(res.duration ?? 0) / 60) * PER_MINUTE.stt);
      } catch {
        /* 이 구간은 대사 없이 둔다 */
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return dropHallucinations([...clean, ...recovered]).sort((a, b) => a.start - b.start);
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
  const clean = await cleanAndRecover(id, utterances, client);
  await store.saveJson(id, 'utterances.json', clean);
  await store.addCost(id, (Number(res.duration ?? 0) / 60) * PER_MINUTE.stt);
  return clean;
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
    const clean = await cleanAndRecover(id, lines, client);
    await store.saveJson(id, 'utterances.json', clean);
    return clean;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
