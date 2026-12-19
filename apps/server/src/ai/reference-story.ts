import type { Project } from '../store';
import type { Preprocessed } from '../media/preprocess';
import { MUSIC_MOODS, QUICK_PROMPT_RULES, QUICK_TARGET_SEC, recipeRules, type Utterance } from '@cutlab/core';

/** 참고 영상에서 관찰한 편집 특성을 독립적인 제작 지시로 적용한다. */
/** 편집 규칙(rules)을 넣은 참고 스타일 편집 지시 */
export const referenceStorySystemFor = (rules: string) => `당신은 영화·드라마의 장면을 선별해 한국어 하이라이트 쇼츠를 만드는 편집자입니다.
제공된 장면 이미지와 시간표시 원본 대사에 근거해 편집 타임라인을 만드세요.
의미 있는 대사, 인물의 표정과 반응, 행동이 완결되는 지점을 우선하세요. 반복과 긴 공백은 제외하세요.
원본 대사가 상황을 전달하면 dialogue로 살리고 대사가 끝날 때까지 필요한 시간을 확보하세요.
원본에 없는 사건, 대사, 이름, 감정의 원인을 지어내지 마세요. 내레이션은 짧고 자연스러운 한국어로 쓰세요.
자막은 짧은 의미 구절로 읽히게 작성하세요.

${rules}

thumbnail은 인물 표정이 보이는 원본 시각과 각 12자 이내 두 줄로 작성하세요.
format은 story-recap, formatReason에는 편집 방향을 한 문장으로 적으세요.
musicMood에는 이야기 전체 분위기에 가장 맞는 배경음악 장르 하나를 고르세요: ${Object.entries(MUSIC_MOODS).map(([id, m]) => `${id}(${m.label})`).join(', ')}.
segments의 start와 end는 원본 영상 초 단위입니다. 전체 출력은 180초와 원본 길이를 넘기지 마세요.
narrate에는 narration을 쓰고, dialogue에는 narration을 null로 두세요. 한국어 원본 대사의 caption은 null입니다. 외국어 대사는 caption에 한국어 번역을 넣으세요.
freeze는 쓰지 마세요. zoomTo, fx, sfx는 null입니다. commentCard는 null입니다.`;

export const referenceStorySystem = referenceStorySystemFor(QUICK_PROMPT_RULES);

/** 바로 만들기 목표 길이(초): 기본 90초(참고 스타일이면 그 목표), 원본이 짧으면 원본의 80% */
export const quickTargetSec = (duration: number, target: number = QUICK_TARGET_SEC) => Math.max(10, Math.min(target, Math.round(duration * 0.8)));

/** 프로젝트에 맞는 편집 지시: 참고 스타일 레시피가 있으면 그 규칙 */
export function referenceSystemFor(p: Project, duration: number): string {
  return p.recipe ? referenceStorySystemFor(recipeRules(p.recipe, quickTargetSec(duration, p.recipe.targetSec))) : referenceStorySystem;
}

export function referenceStoryUser(p: Project, pre: Preprocessed, lines: Utterance[]) {
  return `목표 길이: ${quickTargetSec(pre.duration, p.recipe?.targetSec)}초
원본 길이: ${pre.duration.toFixed(1)}초
화면 크기: ${pre.crop[2]}x${pre.crop[3]}
작품 표시명: ${p.work.title}
화면 전환 시각(초): ${pre.cuts.map((c) => c.toFixed(1)).join(', ') || '없음'}
원본 대사:
${lines.map((u) => `[${u.start.toFixed(1)}~${u.end.toFixed(1)}] ${u.text}`).join('\n') || '(대사 없음)'}
원본 장면과 대사를 우선해 이야기의 흐름을 구성하세요.`;
}
