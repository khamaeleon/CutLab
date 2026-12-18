import type { Utterance } from './timeline';

/** 음성 인식이 조용한 구간·음악에서 흔히 지어내는 문구(실제 대사가 아님) */
const KNOWN = [/시청해\s*주셔서\s*감사합니다/, /유료\s*광고를?\s*포함/, /자막\s*제작/, /uptitle/i, /https?:\/\/|www\./i, /구독과\s*좋아요/, /한글\s*자막\s*by/i, /자막\s*제공/, /MBC\s*뉴스/, /^\s*(아멘|♪+)\s*$/];

/** 자막으로 보여 줄 뜻이 없는 한 음절 소리(신음·감탄) */
const FILLER = /^(아+|으+|음+|어+|오+|우+|에+|흠+|허+|하+|흐+)[.!?~…\s]*$/;

/** 대사로 볼 수 없는 인식 결과인지(점자·기호로 둘러싸인 문구, 흔한 지어낸 문구, 「아」·「으」 같은 소리만) */
export function isHallucinatedText(text: string): boolean {
  if (/[\u2800-\u28ff]/.test(text)) return true; // 점자 문자: 대사에 나올 일이 없다
  if (FILLER.test(text.trim())) return true;
  return KNOWN.some((re) => re.test(text));
}

/**
 * 지어낸 인식 결과를 뺀다: 문구로 알아볼 수 있는 것, 그리고 같은 문장이 3번 넘게 4초 이상씩 반복되는 것
 * (조용한 구간마다 같은 문장을 되풀이하는 전형적인 현상. 짧은 외침 「앉아!」 같은 반복은 남긴다).
 */
export function dropHallucinations(utterances: Utterance[]): Utterance[] {
  const long = new Map<string, number>();
  for (const u of utterances) if (u.end - u.start >= 4) long.set(u.text.trim(), (long.get(u.text.trim()) ?? 0) + 1);
  return utterances.filter((u) => !isHallucinatedText(u.text) && !((long.get(u.text.trim()) ?? 0) >= 3 && u.end - u.start >= 4));
}
