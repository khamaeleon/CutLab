import { writeFile } from 'node:fs/promises';
import type { Emotion } from '@cutlab/core';
import { ELEVEN_PREFIX } from '@cutlab/core';
import { audioDurationMs } from '../media/probe';
import type { VoiceProvider } from './types';

const API = 'https://api.elevenlabs.io/v1';

type VoiceSettings = { stability: number; similarity_boost: number; style: number; use_speaker_boost: boolean };
/** ElevenLabs에는 OpenAI 같은 문장형 지시가 없어, 감정을 voice_settings로 옮긴다. 자동이면 목소리 기본값을 쓴다. */
const EMOTION_SETTINGS: Record<Exclude<Emotion, 'auto'>, VoiceSettings> = {
  calm: { stability: 0.7, similarity_boost: 0.75, style: 0, use_speaker_boost: true },
  warm: { stability: 0.55, similarity_boost: 0.75, style: 0.2, use_speaker_boost: true },
  cheerful: { stability: 0.35, similarity_boost: 0.75, style: 0.45, use_speaker_boost: true },
  tense: { stability: 0.4, similarity_boost: 0.75, style: 0.4, use_speaker_boost: true },
  serious: { stability: 0.65, similarity_boost: 0.75, style: 0.1, use_speaker_boost: true },
};

export type ElevenDeps = {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
  /** 만든 mp3의 길이(ms). 테스트에서 대체 */
  probe?: (file: string) => Promise<number>;
};

/** 실패 사유를 한국어로. 키 값은 절대 넣지 않는다. */
async function failure(res: Response, what: string): Promise<Error> {
  let detail = '';
  try {
    const j = (await res.json()) as { detail?: { message?: string } | string };
    detail = typeof j.detail === 'string' ? j.detail : j.detail?.message ?? '';
  } catch {
    /* 본문이 JSON이 아니면 상태 코드만 알린다 */
  }
  const hint = res.status === 401 ? ' · ELEVENLABS_API_KEY를 확인해 주세요' : res.status === 429 ? ' · 사용량 한도를 넘었어요' : '';
  return new Error(`ElevenLabs ${what} 실패 (${res.status})${detail ? `: ${detail.slice(0, 160)}` : ''}${hint}`);
}

export function elevenVoice(deps: ElevenDeps): VoiceProvider {
  const f = deps.fetch ?? fetch;
  const probe = deps.probe ?? audioDurationMs;
  return {
    async synthesize(text, { voice, emotion, outFile }) {
      const id = voice.startsWith(ELEVEN_PREFIX) ? voice.slice(ELEVEN_PREFIX.length) : voice;
      const settings = emotion && emotion !== 'auto' ? EMOTION_SETTINGS[emotion] : undefined;
      const res = await f(`${API}/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': deps.apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: deps.model, ...(settings && { voice_settings: settings }) }),
      });
      if (!res.ok) throw await failure(res, '음성 생성');
      await writeFile(outFile, Buffer.from(await res.arrayBuffer()));
      return { durationMs: await probe(outFile) };
    },
  };
}

/** 계정에서 쓸 수 있는 목소리. 키가 없거나 실패하면 빈 목록(OpenAI 목소리는 그대로 쓸 수 있게). */
export async function listElevenVoices(deps: { apiKey?: string; fetch?: typeof fetch }): Promise<Array<{ id: string; label: string }>> {
  if (!deps.apiKey) return [];
  try {
    const res = await (deps.fetch ?? fetch)(`${API}/voices`, { headers: { 'xi-api-key': deps.apiKey } });
    if (!res.ok) return [];
    const j = (await res.json()) as { voices?: Array<{ voice_id: string; name: string }> };
    return (j.voices ?? [])
      .filter((v) => /^[A-Za-z0-9]{8,64}$/.test(v.voice_id))
      .map((v) => ({ id: `${ELEVEN_PREFIX}${v.voice_id}`, label: `ElevenLabs · ${v.name}` }));
  } catch {
    return [];
  }
}
