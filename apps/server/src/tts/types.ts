/** 음성 공급자. 나중에 "직접 녹음" 공급자로 교체할 수 있는 지점. */
export interface VoiceProvider {
  synthesize(text: string, opts: { voice: string; instructions: string; outFile: string }): Promise<{ durationMs: number }>;
}
