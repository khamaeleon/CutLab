import { createHash } from 'node:crypto';
import { copyFile, mkdir, rename, rm } from 'node:fs/promises';
import { QUICK_ASSETS } from '../ai/quick-assets';
import { audioDurationMs } from '../media/probe';
import { execa } from 'execa';
import { join } from 'node:path';
import { AUDIO_LEVELS, DEFAULT_STYLE, EMOTIONS, END_CARD_NARRATION, FORMATS, LANGS, QUICK_PLANS, fitToNarration, layoutFun, layoutQuotes, stripEmphasis, type Segment, type Timeline } from '@cutlab/core';
import { loadConfig } from '../config';
import { PER_MINUTE } from '../cost';
import * as store from '../store';
import type { VoiceProvider } from './types';
import { lastStoryVoices } from './elevenlabs';

/** 내레이션 속도(AUDIO_LEVELS.narrationSpeed)와 음량(원본 대사와 같은 라우드니스)을 맞춘다. 실패하면 원래 파일을 그대로 쓴다. */
export async function normalizeVoice(file: string, speed: number = AUDIO_LEVELS.narrationSpeed): Promise<void> {
  const tmp = file.replace(/\.mp3$/, '.norm.mp3');
  try {
    await execa('ffmpeg', ['-v', 'error', '-y', '-i', file, '-af', `${speed !== 1 ? `atempo=${speed},` : ''}loudnorm=I=${AUDIO_LEVELS.targetLufs}:TP=-1.5:LRA=11`, '-ar', '48000', tmp]);
    await rename(tmp, file);
  } catch {
    await rm(tmp, { force: true });
  }
}

/** 음성 끝의 무음을 잘라낸다(엔딩 카드가 말이 끝난 뒤 조용히 늘어지지 않게). 실패하면 그대로 둔다 */
export async function trimTrailingSilence(file: string): Promise<void> {
  const tmp = file.replace(/\.mp3$/, '.trim.mp3');
  try {
    await execa('ffmpeg', ['-v', 'error', '-y', '-i', file, '-af', 'areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse', tmp]);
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
  const instructionsFor = (emotion: keyof typeof EMOTIONS) => [FORMATS[t.format].ttsInstructions, EMOTIONS[emotion].instruction, lang && `Speak in natural ${lang.english}.`]
    .filter(Boolean)
    .join(' ');
  const instructions = instructionsFor(style.emotion);
  // 영상별 내레이션 속도(명대사·명장면은 더 빠르게)
  const speed = t.voiceSpeed ?? AUDIO_LEVELS.narrationSpeed;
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
    // 구간마다 감정을 따로 줄 수 있다(명대사 순위 소개는 활기차게)
    const emotion = seg.voiceEmotion ?? style.emotion;
    const segInstructions = seg.voiceEmotion ? instructionsFor(seg.voiceEmotion) : instructions;
    const textHash = hash8(`${voice}|${segInstructions}|${spoken}|${speed}`);
    if (seg.audio?.textHash === textHash || seg.audio?.textHash === presetVoiceHash(spoken)) {
      segments.push(seg);
      continue;
    }
    const file = `audio/${seg.id}-${textHash}.mp3`;
    try {
      const { durationMs } = await provider.synthesize(spoken, { voice, instructions: segInstructions, emotion, outFile: join(dir, file) });
      spentMs += durationMs;
      await normalizeVoice(join(dir, file), speed);
      // 속도를 바꿨으니 길이는 다시 잰다
      segments.push({ ...seg, audio: { file, durationMs: await audioDurationMs(join(dir, file)).catch(() => durationMs), textHash } });
    } catch (e) {
      failed.push(`${seg.id} (${(e as Error).message})`);
      const { audio: _drop, ...rest } = seg;
      segments.push(rest as Segment);
    }
  }

  // 엔딩 카드 내레이션(좋아요·구독 부탁): 같은 목소리로, 실패해도 영상은 그대로 만든다
  let branding = t.branding;
  if (branding?.endCard && !only) {
    // 저장된 편집표는 내레이션이 미리 녹음된 목소리라, 엔딩 문장도 같은 목소리로 녹음해 둔 파일을 쓴다
    const plan = (await store.getProject(id)).quickPlan;
    const preset = plan ? QUICK_PLANS.find((x) => x.id === plan)?.endCardVoiceFile : undefined;
    const textHash = preset ? presetVoiceHash(END_CARD_NARRATION) : hash8(`${voice}|${instructions}|${END_CARD_NARRATION}|${speed}`);
    if (preset && branding.voice?.textHash !== textHash) {
      const file = 'audio/endcard-preset.mp3';
      try {
        await copyFile(join(QUICK_ASSETS, preset), join(dir, file));
        await normalizeVoice(join(dir, file));
        await trimTrailingSilence(join(dir, file));
        branding = { ...branding, voice: { file, durationMs: await audioDurationMs(join(dir, file)), textHash } };
      } catch {
        const { voice: _v, ...rest } = branding;
        branding = rest;
      }
    } else if (branding.voice?.textHash !== textHash) {
      const file = `audio/endcard-${textHash}.mp3`;
      try {
        const { durationMs } = await provider.synthesize(END_CARD_NARRATION, { voice, instructions, emotion: style.emotion, outFile: join(dir, file) });
        spentMs += durationMs;
        await normalizeVoice(join(dir, file), speed);
        await trimTrailingSilence(join(dir, file));
        branding = { ...branding, voice: { file, durationMs: await audioDurationMs(join(dir, file)).catch(() => durationMs), textHash } };
      } catch {
        const { voice: _v, ...rest } = branding;
        branding = rest;
      }
    }
  }

  // 명대사·명장면·재미 요소는 음성 길이로 멈춤 화면·순위표·스티커 시각을 다시 맞춘다
  const timeline = layoutFun(layoutQuotes(fitToNarration({ ...t, segments, ...(branding && { branding }) }).timeline));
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
