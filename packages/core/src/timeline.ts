import { z } from 'zod';
import { LayoutSchema } from './layout';
import { FX_TYPES, LANG_IDS, SFX_NAMES } from './extras';
import { MUSIC_MOOD_IDS } from './music-mood';

export type FormatId = 'story-recap' | 'movie-message';
export const FORMAT_IDS = ['story-recap', 'movie-message'] as const;

export type GuardrailRule =
  | 'narration-coverage'
  | 'raw-audio-run'
  | 'length'
  | 'format-repeat'
  | 'banned-words'
  | 'narration-overflow'
  | 'missing-audio'
  | 'untranslated-dialogue'
  | 'text-overflow'
  | 'sfx-density'
  | 'silent-opening';
export const GUARDRAIL_RULES = [
  'narration-coverage',
  'raw-audio-run',
  'length',
  'format-repeat',
  'banned-words',
  'narration-overflow',
  'missing-audio',
  'untranslated-dialogue',
  'text-overflow',
  'sfx-density',
  'silent-opening',
] as const;

/** STT result line (seconds, relative to clip start). */
export type Utterance = { start: number; end: number; text: string; lang?: string };

const num = z.number().finite();
const RectSchema = z.tuple([num, num, num.nonnegative(), num.nonnegative()]);
export type Rect = z.infer<typeof RectSchema>;

const Range = z.tuple([num.nonnegative(), num.nonnegative()]).refine(([a, b]) => b > a, {
  message: 'src end must be greater than start',
});

const Audio = z.object({ file: z.string(), durationMs: num.nonnegative(), textHash: z.string() });
/** 이 구간으로 들어올 때의 전환 효과: 금빛 빛 번짐·화이트 플래시·줌 블러 */
export const TRANSITIONS = ['leak', 'flash', 'zoom'] as const;
export type Transition = (typeof TRANSITIONS)[number];
const Effect = z.object({ zoomTo: RectSchema.optional(), transition: z.enum(TRANSITIONS).optional(), /** 같은 장면에서 이어지는 대사를 살짝 확대하는 배율 */ punch: z.number().min(1).max(1.4).optional(), focus: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional() }).strict();
const FxList = z.array(z.object({ type: z.enum(FX_TYPES), at: num.nonnegative() })).optional();
const SfxList = z.array(z.object({ name: z.enum(SFX_NAMES), at: num.nonnegative() })).optional();

/** 이야기 흐름에서 이 장면의 역할(바로 만들기): 훅 · 기(상황) · 승(전개) · 전(갈등 고조·반전) · 결(진실·해소) */
export const BEATS = ['hook', 'setup', 'rise', 'turn', 'resolve'] as const;
export type Beat = (typeof BEATS)[number];
export const BEAT_LABELS: Record<Beat, string> = { hook: '훅', setup: '기', rise: '승', turn: '전', resolve: '결' };
const BeatField = z.enum(BEATS).optional();

const Narrate = z.object({
  id: z.string(),
  type: z.literal('narrate'),
  src: Range,
  narration: z.string().min(1),
  narrationMuted: z.boolean().optional(),
  caption: z.string().optional(),
  beat: BeatField,
  effect: Effect.optional(),
  audio: Audio.optional(),
  fx: FxList,
  sfx: SfxList,
});
const Dialogue = z
  .object({
    id: z.string(),
    type: z.literal('dialogue'),
    src: Range,
    caption: z.string().optional(),
    beat: BeatField,
    effect: Effect.optional(),
    fx: FxList,
    sfx: SfxList,
  })
  .strict();
const Freeze = z.object({
  id: z.string(),
  type: z.literal('freeze'),
  src: num.nonnegative(),
  dur: num.positive(),
  narration: z.string().optional(),
  narrationMuted: z.boolean().optional(),
  caption: z.string().optional(),
  effect: Effect.optional(),
  audio: Audio.optional(),
  fx: FxList,
  sfx: SfxList,
});

export const SegmentSchema = z.discriminatedUnion('type', [Narrate, Dialogue, Freeze]);
export type Segment = z.infer<typeof SegmentSchema>;
export type NarrateSegment = z.infer<typeof Narrate>;
export type DialogueSegment = z.infer<typeof Dialogue>;
export type FreezeSegment = z.infer<typeof Freeze>;

export const TimelineSchema = z.object({
  version: z.literal(2),
  format: z.enum(FORMAT_IDS),
  title: z.tuple([z.string(), z.string()]),
  workTitle: z.string(),
  source: z.object({ width: num.positive(), height: num.positive(), duration: num.positive(), crop: RectSchema }),
  segments: z.array(SegmentSchema),
  narrationMode: z.enum(['voice', 'caption']).optional(),
  editingPreset: z.literal('reference-story').optional(),
  subtitleOverrides: z.record(z.string(), z.string()).optional(),
  customSubtitles: z.array(z.object({
    id: z.string(), start: num.nonnegative(), end: num.positive(), text: z.string(),
  }).refine((cue) => cue.end > cue.start, { message: '자막 끝은 시작보다 늦어야 해요' })).optional(),
  /** 목표 길이(초): 1분·2분·3분 */
  targetSec: z.union([z.literal(60), z.literal(120), z.literal(180)]).optional(),
  /** 내 채널 이름으로 쓴 질문·한마디 카드(출력 시간 기준, 초) */
  commentCard: z.object({ text: z.string().min(1), at: num.nonnegative(), dur: num.positive() }).optional(),
  thumbnail: z.object({ frameTime: num.nonnegative(), text: z.tuple([z.string(), z.string()]) }).optional(),
  language: z.enum(LANG_IDS).optional(),
  /** 제목·자막·하단 제목 위치 조정 */
  layout: LayoutSchema.optional(),
  /** 채널 브랜딩: 훅 뒤 오프닝(필름 띠 + 코너 배지), 끝에 엔딩 카드(END_CARD_SEC초, 좋아요·구독). logo는 프로젝트 폴더 기준 파일 */
  branding: z.object({
    name: z.string().max(40),
    handle: z.string().max(40).optional(),
    tagline: z.string().max(40).optional(),
    logo: z.string().optional(),
    intro: z.boolean(),
    endCard: z.boolean(),
    /** 엔딩 카드 내레이션(좋아요·구독 부탁) 음성 */
    voice: z.object({ file: z.string(), durationMs: z.number().nonnegative(), textHash: z.string() }).optional(),
    /** 채널 엔딩 음악(마지막 장면부터 엔딩 카드까지) */
    outro: z.string().optional(),
    /** 채널 오프닝 음악(훅 동안 깔리고, hitSec의 큰 한 방이 필름 띠와 맞게) */
    introMusic: z.object({ file: z.string(), hitSec: z.number().nonnegative() }).optional(),
  }).optional(),
  /** 최하단 작품 제목 대신 그릴 작품 로고(프로젝트 폴더 기준 PNG, aspect = 너비/높이). 없으면 workTitle 글자 */
  workLogo: z.object({ file: z.string(), aspect: z.number().positive() }).optional(),
  /** 자동 배경음악 장르(분위기). 장르별로 만들어 둔 곡에서 고른다 */
  musicMood: z.enum(MUSIC_MOOD_IDS).optional(),
  /** 배경음악(프로젝트 폴더 기준 파일). volume은 0~1 배율, 페이드는 초 */
  music: z.object({
    file: z.string(),
    volume: z.number().min(0).max(1),
    fadeIn: num.nonnegative(),
    fadeOut: num.nonnegative(),
  }).optional(),
  confirmed: z.boolean(),
  overrides: z.array(z.enum(GUARDRAIL_RULES)),
});
export type Timeline = z.infer<typeof TimelineSchema>;

export type WorkInfo = {
  title: string;
  year?: string;
  director?: string;
  cast?: string[];
  platforms?: string[];
  characters?: Array<{ name: string; note: string }>;
  synopsis?: string;
};

export function parseTimeline(json: unknown): Timeline {
  return TimelineSchema.parse(json);
}
