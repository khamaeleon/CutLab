/** OpenAI 요금(USD). 2026-12 기준 공식 요금표. 바뀌면 여기만 고친다. */
export const TEXT_PRICES: Record<string, { input: number; output: number }> = {
  'gpt-5.4-mini': { input: 0.75, output: 4.5 },
  'gpt-5.4': { input: 2.5, output: 15 },
  'gpt-5.5': { input: 5, output: 30 },
  'gpt-5-mini': { input: 0.25, output: 2 },
};
export const PER_MINUTE = { stt: 0.006, tts: 0.015 };

export function textCost(model: string, usage?: { input_tokens?: number; output_tokens?: number }): number {
  const p = TEXT_PRICES[model] ?? TEXT_PRICES['gpt-5.4'];
  if (!usage) return 0;
  return ((usage.input_tokens ?? 0) * p.input + (usage.output_tokens ?? 0) * p.output) / 1e6;
}
