import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_STYLE, EMOTIONS, FORMATS, LANGS, fitToNarration, stripEmphasis, type Segment, type Timeline } from '@cutlab/core';
import { loadConfig } from '../config';
import { PER_MINUTE } from '../cost';
import * as store from '../store';
import type { VoiceProvider } from './types';

const hash8 = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 8);

/** 음성이 없거나 문장·목소리가 바뀐 구간만 새로 만든다. 일부 실패해도 성공분은 저장한다. */
export async function narrateAll(id: string, provider: VoiceProvider, only?: string[]): Promise<Timeline> {
  await store.updateProject(id, { status: 'voicing', error: undefined });
  const t = (await store.loadTimeline(id))!;
  if (t.narrationMode === 'caption') {
    await store.updateProject(id, { status: 'draft' });
    return t;
  }
  const style = (await store.getProject(id)).style ?? DEFAULT_STYLE;
  const voice = style.voice ?? loadConfig().voices[t.format];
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
    if (seg.audio?.textHash === textHash) {
      segments.push(seg);
      continue;
    }
    const file = `audio/${seg.id}-${textHash}.mp3`;
    try {
      const { durationMs } = await provider.synthesize(spoken, { voice, instructions, emotion: style.emotion, outFile: join(dir, file) });
      spentMs += durationMs;
      segments.push({ ...seg, audio: { file, durationMs, textHash } });
    } catch (e) {
      failed.push(`${seg.id} (${(e as Error).message})`);
      const { audio: _drop, ...rest } = seg;
      segments.push(rest as Segment);
    }
  }

  const { timeline } = fitToNarration({ ...t, segments });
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
