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

/** 같은 짧은 문구가 이만큼 넘게 연달아 나오면 지어낸 것으로 본다(「GO!」를 1초마다 수십 번 등). 실제 외침 반복(「앉아! 앉아!」)은 이보다 적다 */
const REPEAT_RUN = 6;
const norm = (t: string) => t.trim().replace(/[.!?~…,\s]/g, '').toLowerCase();

/**
 * 지어낸 인식 결과를 뺀다: 문구로 알아볼 수 있는 것, 같은 문장이 3번 넘게 4초 이상씩 반복되는 것
 * (조용한 구간마다 같은 문장을 되풀이하는 전형적인 현상), 같은 짧은 문구가 REPEAT_RUN번 넘게 연달아 나오는 것.
 * 짧은 외침 「앉아!」 같은 몇 번의 반복은 남긴다.
 */
export function dropHallucinations(utterances: Utterance[]): Utterance[] {
  const long = new Map<string, number>();
  for (const u of utterances) if (u.end - u.start >= 4) long.set(u.text.trim(), (long.get(u.text.trim()) ?? 0) + 1);
  // 시간 순서로 같은 문구가 이어지는 묶음의 길이
  const order = utterances.map((u, i) => i).sort((x, y) => utterances[x]!.start - utterances[y]!.start);
  const inRun = new Set<number>();
  for (let i = 0; i < order.length; ) {
    let j = i;
    const key = norm(utterances[order[i]!]!.text);
    while (j + 1 < order.length && norm(utterances[order[j + 1]!]!.text) === key) j++;
    if (key && j - i + 1 > REPEAT_RUN) for (let k = i; k <= j; k++) inRun.add(order[k]!);
    i = j + 1;
  }
  return utterances.filter((u, i) => !inRun.has(i) && !isHallucinatedText(u.text) && !((long.get(u.text.trim()) ?? 0) >= 3 && u.end - u.start >= 4));
}
