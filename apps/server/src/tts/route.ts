import { ELEVEN_PREFIX } from '@cutlab/core';
import type { VoiceProvider } from './types';

/** 성우 id가 el:로 시작하면 ElevenLabs, 아니면 OpenAI로 보낸다. */
export function routedVoice(openai: VoiceProvider, eleven: VoiceProvider | undefined): VoiceProvider {
  return {
    synthesize(text, opts) {
      if (!opts.voice.startsWith(ELEVEN_PREFIX)) return openai.synthesize(text, opts);
      if (!eleven) return Promise.reject(new Error('ElevenLabs 목소리를 쓰려면 .env에 ELEVENLABS_API_KEY를 설정해 주세요'));
      return eleven.synthesize(text, opts);
    },
  };
}
