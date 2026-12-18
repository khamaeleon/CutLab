import { createHash } from 'node:crypto';
import { mkdir, rename, rm } from 'node:fs/promises';
import { execa } from 'execa';
import { join } from 'node:path';
import { AUDIO_LEVELS, DEFAULT_STYLE, EMOTIONS, END_CARD_NARRATION, FORMATS, LANGS, fitToNarration, stripEmphasis, type Segment, type Timeline } from '@cutlab/core';
import { loadConfig } from '../config';
import { PER_MINUTE } from '../cost';
import * as store from '../store';
import type { VoiceProvider } from './types';
import { lastStoryVoices } from './elevenlabs';

/** 내레이션 음량을 원본 대사와 같은 라우드니스로 맞춘다. 실패하면 원래 파일을 그대로 쓴다. */
export async function normalizeVoice(file: string): Promise<void> {
  const tmp = file.replace(/\.mp3$/, '.norm.mp3');
  try {
    await execa('ffmpeg', ['-v', 'error', '-y', '-i', file, '-af', `loudnorm=I=${AUDIO_LEVELS.targetLufs}:TP=-1.5:LRA=11`, '-ar', '48000', tmp]);
    await rename(tmp, file);
  } catch {
    await rm(tmp, { force: true });
  }
}

const hash8 = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 8);
/** 저장된 편집표에 딸린 미리 만든 음성의 textHash. 문장이 바뀌면 달라져서 새로 만든다. */
export const presetVoiceHash = (spoken: string) => `preset-${hash8(spoken)}`;

/** 음성이 없거나 문장·목소리가 바뀐 구간만 새로 만든다. 일부 실패해도 성공분은 저장한다. */
export async function narrateAll(id: string, provider: VoiceProvider, only?: string[]): Promise<Timeline> {
  await store.updateProject(id, { status: 'voicing', error: undefined });
  const t = (await store.loadTimeline(id))!;
  if (t.narrationMode === 'caption') {
    await store.updateProject(id, { status: 'draft' });
    return t;
  }
  const style = (await store.getProject(id)).style ?? DEFAULT_STYLE;
  // 성우를 고르지 않았으면 줄거리 낭독 성우 목록의 첫 성우, 그것도 없으면 .env 기본값
  const voice = style.voice ?? lastStoryVoices()[0]?.id ?? loadConfig().voices[t.format];
  const lang = t.language && t.language !== 'ko' ? LANGS.find((l) => l.id === t.language) : undefined;
  const instructions = [FORMATS[t.format].ttsInstructions, EMOTIONS[style.emotion].instruction, lang && `Speak in natural ${lang.english}.`]
    .filter(Boolean)
    .join(' ');
  const dir = store.projectDir(id);
  await mkdir(join(dir, 'audio'), { recursive: true });

  const failed: string[] = [];
  let spentMs = 0;
  const segments: Segment[] = [];
  for (const seg of t.segments) {
    if (seg.type === 'dialogue' || seg.narrationMuted || !seg.narration || (only && !only.includes(seg.id))) {
      segments.push(seg);
      continue;
    }
    const spoken = stripEmphasis(seg.narration);
    const textHash = hash8(`${voice}|${instructions}|${spoken}`);
    if (seg.audio?.textHash === textHash || seg.audio?.textHash === presetVoiceHash(spoken)) {
      segments.push(seg);
      continue;
    }
    const file = `audio/${seg.id}-${textHash}.mp3`;
    try {
      const { durationMs } = await provider.synthesize(spoken, { voice, instructions, emotion: style.emotion, outFile: join(dir, file) });
      spentMs += durationMs;
      await normalizeVoice(join(dir, file));
      segments.push({ ...seg, audio: { file, durationMs, textHash } });
    } catch (e) {
      failed.push(`${seg.id} (${(e as Error).message})`);
      const { audio: _drop, ...rest } = seg;
      segments.push(rest as Segment);
    }
  }

  // 엔딩 카드 내레이션(좋아요·구독 부탁): 같은 목소리로, 실패해도 영상은 그대로 만든다
  let branding = t.branding;
  if (branding?.endCard && !only) {
    const textHash = hash8(`${voice}|${instructions}|${END_CARD_NARRATION}`);
    if (branding.voice?.textHash !== textHash) {
      const file = `audio/endcard-${textHash}.mp3`;
      try {
        const { durationMs } = await provider.synthesize(END_CARD_NARRATION, { voice, instructions, emotion: style.emotion, outFile: join(dir, file) });
        spentMs += durationMs;
        await normalizeVoice(join(dir, file));
        branding = { ...branding, voice: { file, durationMs, textHash } };
      } catch {
        const { voice: _v, ...rest } = branding;
        branding = rest;
      }
    }
  }

  const { timeline } = fitToNarration({ ...t, segments, ...(branding && { branding }) });
  await store.saveTimeline(id, timeline);
  if (spentMs) await store.addCost(id, (spentMs / 60000) * PER_MINUTE.tts);
  if (failed.length) {
    const msg = `음성 생성 실패: ${failed.join(', ')}`;
    await store.updateProject(id, { status: 'error', error: msg });
    throw new Error(msg);
  }
  await store.updateProject(id, { status: 'draft' });
  return timeline;
}
