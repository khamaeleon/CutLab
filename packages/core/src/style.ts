import { FORMATS } from './formats';
import type { FormatId } from './timeline';
import type { Extras } from './settings';
import type { Layout } from './layout';

export type Perspective = 'auto' | 'empathy' | 'critique' | 'psychology' | 'foreshadow' | 'viewpoint' | 'playbyplay';
export type NarrationShareChoice = 'auto' | number;
export type Emotion = 'auto' | 'calm' | 'warm' | 'cheerful' | 'tense' | 'serious';
export type NarrationMode = 'voice' | 'caption';

export type Style = {
  perspective: Perspective;
  narrationShare: NarrationShareChoice;
  /** OpenAI TTS 목소리. 없으면 포맷 기본(.env) */
  voice?: string;
  emotion: Emotion;
  /** 음성과 자막을 함께 쓰거나 대본을 자막으로만 표시한다. */
  narrationMode?: NarrationMode;
  /** 댓글 카드·효과음·강조 효과 사용 여부. 없으면 채널 설정 기본값 */
  extras?: Extras;
  /** 제목·자막·하단 제목 위치(만들기 화면에서 정함) */
  layout?: Layout;
};

export const DEFAULT_STYLE: Style = { perspective: 'auto', narrationShare: 'auto', emotion: 'auto' };

export const PERSPECTIVES: Record<Perspective, { label: string; guide: string }> = {
  auto: { label: '자동', guide: '포맷에 맞는 기본 해설 시각을 쓰세요.' },
  empathy: { label: '공감', guide: '해설 시각: 공감. 옆에서 함께 보며 인물의 감정에 공감하고 거드는 감상 위주로 말하세요.' },
  critique: {
    label: '비평',
    guide: '해설 시각: 비평. 연출(구도·카메라·편집), 연기, 전개를 근거를 들어 평가하는 리뷰처럼 말하세요. 화면에 보이는 것을 근거로 삼으세요.',
  },
  psychology: { label: '심리', guide: '해설 시각: 심리. 인물의 속마음과 행동의 이유를 풀어 주세요. 표정·말투·행동을 근거로 드세요.' },
  foreshadow: {
    label: '복선',
    guide: '해설 시각: 복선. 장면 속 숨은 의미와 나중에 이어질 수 있는 단서를 짚어 주세요. 사용자가 준 정보 밖의 결말은 지어내지 마세요.',
  },
  viewpoint: { label: '관점', guide: '해설 시각: 관점. 주인공이 아닌 다른 인물의 입장에서 같은 사건을 다시 바라보며 말하세요.' },
  playbyplay: { label: '중계', guide: '해설 시각: 중계. 스포츠 중계처럼 실황으로 생생하고 재치 있게 해설하세요(과장된 감탄은 짧게).' },
};

export const EMOTIONS: Record<Emotion, { label: string; instruction: string }> = {
  auto: { label: '자동', instruction: '' },
  calm: { label: '차분', instruction: '감정: 차분하고 담담하게.' },
  warm: { label: '따뜻', instruction: '감정: 따뜻하고 다정하게.' },
  cheerful: { label: '명랑', instruction: '감정: 밝고 명랑하게.' },
  tense: { label: '긴장', instruction: '감정: 낮은 목소리로 긴장감 있게.' },
  serious: { label: '진지', instruction: '감정: 진지하고 무게감 있게.' },
};

/** OpenAI TTS 목소리(성별·느낌은 대략적인 안내). */
export const VOICES: Array<{ id: string; label: string }> = [
  { id: 'onyx', label: 'Onyx · 남 · 낮고 묵직' },
  { id: 'echo', label: 'Echo · 남 · 부드러움' },
  { id: 'ash', label: 'Ash · 남 · 또렷함' },
  { id: 'ballad', label: 'Ballad · 남 · 감성' },
  { id: 'verse', label: 'Verse · 남 · 표현력' },
  { id: 'cedar', label: 'Cedar · 남 · 자연스러움' },
  { id: 'fable', label: 'Fable · 중성 · 이야기꾼' },
  { id: 'alloy', label: 'Alloy · 중성 · 담백' },
  { id: 'nova', label: 'Nova · 여 · 밝고 친근' },
  { id: 'shimmer', label: 'Shimmer · 여 · 맑음' },
  { id: 'coral', label: 'Coral · 여 · 따뜻함' },
  { id: 'sage', label: 'Sage · 여 · 차분' },
  { id: 'marin', label: 'Marin · 여 · 자연스러움' },
];
/** ElevenLabs 목소리는 "el:<voice_id>"로 저장한다. */
export const ELEVEN_PREFIX = 'el:';
export const isElevenVoice = (v: unknown): v is string => typeof v === 'string' && /^el:[A-Za-z0-9]{8,64}$/.test(v);
export const isVoice = (v: unknown): v is string => VOICES.some((x) => x.id === v) || isElevenVoice(v);

/** 프롬프트에 넣을 목표 내레이션 비중 범위. */
export function shareRange(style: Pick<Style, 'narrationShare'>, format: FormatId): [number, number] {
  if (style.narrationShare === 'auto') return FORMATS[format].narrationShare;
  // 허용 범위는 10~60%. 예전에 저장된 값(0.8 등)도 범위 안으로 맞춰 최소가 최대보다 커지지 않게 한다.
  const s = Math.min(0.6, Math.max(0.1, style.narrationShare));
  const round = (n: number) => Math.round(n * 100) / 100;
  return [Math.max(0.1, round(s - 0.02)), Math.min(0.6, round(s + 0.02))];
}
