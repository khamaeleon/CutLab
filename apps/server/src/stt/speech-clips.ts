import { createReadStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execa } from 'execa';
import type { Utterance } from '@cutlab/core';
import type { Clip } from '../media/assemble';
import { libraryDir, getItem } from '../library';
import { loadConfig } from '../config';
import { openaiClient } from './transcribe';
import { PER_MINUTE } from '../cost';
import { probe } from '../media/probe';

type Heard = Utterance[];
export type SpeechSelection = { clips: Clip[]; utterances: Utterance[]; costUsd: number };
type SpeechSpan = { start: number; end: number };
const cache = new Map<string, Promise<SpeechSelection>>();
const PAD = 0.25;
const JOIN_GAP = 1.25;
const STT_CHUNK_SEC = 8 * 60;

function selectionKey(clips: Clip[]) {
  return JSON.stringify(clips.map(({ libraryId, start, end }) => ({ libraryId, start: Math.round(start * 10) / 10, end: Math.round(end * 10) / 10 })));
}

export async function cachedSpeechSelection(clips: Clip[]): Promise<SpeechSelection | null> {
  return (await cache.get(selectionKey(clips))) ?? null;
}

async function transcribeClip(clip: Clip): Promise<{ heard: Heard; costUsd: number }> {
  const item = await getItem(clip.libraryId);
  if (!item.file || item.status !== 'ready') throw new Error(`“${item.title}” 영상이 아직 준비되지 않았어요`);
  const duration = clip.end - clip.start;
  if (!(await probe(join(libraryDir(item.id), item.file))).hasAudio) return { heard: [], costUsd: 0 };
  const heard: Heard = [];
  let costUsd = 0;
  for (let offset = 0; offset < duration; offset += STT_CHUNK_SEC) {
    const chunkDuration = Math.min(STT_CHUNK_SEC, duration - offset);
    const temp = await mkdtemp(join(tmpdir(), 'cutlab-speech-'));
    const audio = join(temp, 'speech.mp3');
    try {
      await execa('ffmpeg', [
        '-v', 'error', '-y', '-ss', (clip.start + offset).toFixed(3), '-i', join(libraryDir(item.id), item.file),
        '-t', chunkDuration.toFixed(3), '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', audio,
      ]);
      const response = await openaiClient().audio.transcriptions.create({
        file: createReadStream(audio),
        model: loadConfig().sttModel,
        response_format: 'verbose_json',
        timestamp_granularities: ['segment', 'word'],
      });
      const lang: string | undefined = response.language;
      heard.push(...(response.segments ?? [])
        .map((segment: any) => ({ start: offset + Number(segment.start), end: offset + Number(segment.end), text: String(segment.text).trim(), lang }))
        .filter((entry: Utterance) => entry.text.length > 0 && entry.end > entry.start));
      costUsd += (Number(response.duration ?? chunkDuration) / 60) * PER_MINUTE.stt;
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }
  return { heard, costUsd };
}

function groupSpeech(heard: Heard, duration: number): Array<{ span: SpeechSpan; heard: Heard }> {
  if (!heard.length) return [];
  const groups: Array<{ span: SpeechSpan; heard: Heard }> = [];
  let current = [heard[0]];
  for (const line of heard.slice(1)) {
    if (line.start - current[current.length - 1].end > JOIN_GAP) {
      groups.push(makeGroup(current, duration));
      current = [line];
    } else current.push(line);
  }
  groups.push(makeGroup(current, duration));
  return groups;
}

function makeGroup(heard: Heard, duration: number) {
  return {
    span: {
      start: Math.max(0, heard[0].start - PAD),
      end: Math.min(duration, heard[heard.length - 1].end + PAD),
    },
    heard,
  };
}

/** 대사가 인식된 부분만 클립으로 남기고, 인식된 대사는 최종 영상 기준 시각으로 보존한다. */
export async function speechOnlyClips(clips: Clip[]): Promise<SpeechSelection> {
  const key = selectionKey(clips);
  const cached = cache.get(key);
  if (cached) return cached;
  const job = (async () => {
    const result: SpeechSelection = { clips: [], utterances: [], costUsd: 0 };
    let timelineOffset = 0;
    for (const clip of clips) {
      const { heard, costUsd } = await transcribeClip(clip);
      result.costUsd += costUsd;
      const groups = groupSpeech(heard, clip.end - clip.start);
      for (const group of groups) {
        const start = Math.round((clip.start + group.span.start) * 10) / 10;
        const end = Math.round((clip.start + group.span.end) * 10) / 10;
        if (end - start < 0.4) continue;
        result.clips.push({ libraryId: clip.libraryId, start, end });
        for (const line of group.heard) {
          const lineStart = Math.max(group.span.start, line.start);
          const lineEnd = Math.min(group.span.end, line.end);
          if (lineEnd <= lineStart) continue;
          result.utterances.push({
            start: Math.round((timelineOffset + lineStart - group.span.start) * 100) / 100,
            end: Math.round((timelineOffset + lineEnd - group.span.start) * 100) / 100,
            text: line.text,
            ...(line.lang && { lang: line.lang }),
          });
        }
        timelineOffset += end - start;
      }
    }
    result.costUsd = Math.round(result.costUsd * 1e6) / 1e6;
    return result;
  })();
  cache.set(key, job);
  try {
    const result = await job;
    cache.set(selectionKey(result.clips), Promise.resolve(result));
    while (cache.size > 24) cache.delete(cache.keys().next().value!);
    return result;
  } catch (error) {
    cache.delete(key);
    throw error;
  }
}
