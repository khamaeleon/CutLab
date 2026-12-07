import type { FormatId } from './timeline';

export type FormatDef = {
  label: string;
  accent: string;
  voiceEnv: 'TTS_VOICE_RECAP' | 'TTS_VOICE_MESSAGE';
  ttsInstructions: string;
  promptGuide: string;
  /** 목표 내레이션 비중(최소, 최대). 60% 미만은 수익 창출 위험. */
  narrationShare: [number, number];
};

export type TargetSec = 60 | 120 | 180;
export const TARGETS: Array<{ sec: TargetSec; label: string }> = [
  { sec: 60, label: '1분' },
  { sec: 120, label: '2분' },
  { sec: 180, label: '3분' },
];
export const targetLabel = (sec: number) => TARGETS.find((t) => t.sec === sec)?.label ?? `${sec}초`;

export const FORMATS: Record<FormatId, FormatDef> = {
  'story-recap': {
    label: '스토리 몰아보기',
    accent: '#FF3B30',
    voiceEnv: 'TTS_VOICE_RECAP',
    ttsInstructions:
      '한국어 드라마 요약 내레이터. 반말 스토리텔링. 서두르지 말고 보통 속도로, 문장 끝을 살짝 끌어 다음 장면으로 넘기는 느낌. 쉼표에서 짧게 쉰다.',
    promptGuide: [
      '포맷: 스토리 몰아보기 (드라마·영화의 긴장감 있는 전개를 압축).',
      '- 내레이션은 반말 스토리텔링. 인물 이름을 주어로 세우고 "~하던 ○○는", "~하는데" 처럼 다음 대사로 넘긴다.',
      '- 내레이션 1~2문장마다 핵심 원본 대사(dialogue, 한 번에 5초 이하)를 넣어 장면이 직접 말하게 한다.',
      '- 내레이션 비중 60~65%. 모든 순간을 설명하지 말고, 대사와 표정이 보여주는 것은 원본에 맡긴다.',
      '- 제목은 갈등을 압축한 자극적인 한 줄이되 욕설·비하 표현은 쓰지 않는다.',
    ].join('\n'),
    narrationShare: [0.6, 0.65],
  },
  'movie-message': {
    label: '명작 메시지',
    accent: '#FFD600',
    voiceEnv: 'TTS_VOICE_MESSAGE',
    ttsInstructions: '한국어 영화 해설 내레이터. 차분하고 따뜻한 존댓말, 여운 있게 또박또박.',
    promptGuide: [
      '포맷: 명작 메시지 (감동·교훈이 있는 명작 장면).',
      '- 내레이션은 존댓말("~했죠", "~였는데요"). 상황, 배경, 인물의 심리를 설명한다.',
      '- 감정이 실린 핵심 원본 대사(dialogue, 한 번에 5초 이하)를 1분당 2~4회 넣는다.',
      '- 내레이션 비중 60~70%. 설명은 꼭 필요한 맥락만, 감정은 장면과 대사에 맡긴다.',
      '- 마지막 1~2문장은 장면에서 얻을 수 있는 메시지로 마무리한다.',
      '- 제목은 "~해야 하는 이유", "~인 이유" 같은 메시지형.',
    ].join('\n'),
    narrationShare: [0.6, 0.7],
  },
};

/** 최근 2편이 같은 포맷이면 다른 포맷을 제안한다. */
export function suggestAlternate(recent: FormatId[]): FormatId | null {
  const [a, b] = recent;
  if (!a || a !== b) return null;
  return a === 'story-recap' ? 'movie-message' : 'story-recap';
}
