/** OpenAI 요금(USD, 100만 토큰당). 바뀌면 여기만 고친다. */
export const TEXT_PRICES: Record<string, { input: number; output: number }> = {
  'gpt-5.4-mini': { input: 0.75, output: 4.5 },
  'gpt-5.4': { input: 2.5, output: 15 },
  'gpt-5.5': { input: 5, output: 30 },
  'gpt-5-mini': { input: 0.25, output: 2 },
};
export const PER_MINUTE = { stt: 0.006, tts: 0.015 };
export const KRW_PER_USD = 1450;

export function textCost(model: string, usage?: { input_tokens?: number; output_tokens?: number }): number {
  const p = TEXT_PRICES[model] ?? TEXT_PRICES['gpt-5.4'];
  if (!usage) return 0;
  return ((usage.input_tokens ?? 0) * p.input + (usage.output_tokens ?? 0) * p.output) / 1e6;
}

/**
 * 만들기 전 예상 비용. 대사 인식 + 장면 분석(키프레임·재시도 여유) + 설명란 + TTS(다시 만들기 여유).
 * 실제 사용량과 ±50% 정도 차이 날 수 있다.
 */
export function estimateCost(o: { usedSec: number; targetSec: number; share: number; model: string }): { usd: number; krw: number } {
  const stt = (o.usedSec / 60) * PER_MINUTE.stt;
  const frames = Math.min(60, Math.ceil(o.usedSec / 2) + Math.ceil(o.usedSec / 20));
  const analysis =
    textCost(o.model, { input_tokens: frames * 100 + 3000 + o.usedSec * 3, output_tokens: 2500 + o.targetSec * 15 }) * 1.3;
  const metadata = textCost(o.model, { input_tokens: 1500, output_tokens: 400 });
  const tts = ((o.targetSec * o.share) / 60) * PER_MINUTE.tts * 1.5;
  const usd = stt + analysis + metadata + tts;
  return { usd, krw: Math.round(usd * KRW_PER_USD) };
}
