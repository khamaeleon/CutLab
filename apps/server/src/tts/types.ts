import type { Emotion } from '@cutlab/core';

/** 음성 공급자. 나중에 "직접 녹음" 공급자로 교체할 수 있는 지점. */
export interface VoiceProvider {
  /** instructions는 OpenAI용 문장형 지시, emotion은 지시를 못 받는 공급자(ElevenLabs)용 */
  synthesize(text: string, opts: { voice: string; instructions: string; emotion?: Emotion; outFile: string }): Promise<{ durationMs: number }>;
}
