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
const Effect = z.object({ zoomTo: RectSchema.optional(), transition: z.enum(TRANSITIONS).optional(), /** 같은 장면에서 이어지는 대사를 살짝 확대하는 배율 */ punch: z.number().min(1).max(1.4).optional(), /** 재생 빠르기(슬로우모션). 0.25~1, 구간 길이는 원본 길이÷speed */ speed: z.number().min(0.25).max(1).optional(), focus: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional() }).strict();
const FxList = z.array(z.object({ type: z.enum(FX_TYPES), at: num.nonnegative() })).optional();
const SfxList = z.array(z.object({ name: z.enum(SFX_NAMES), at: num.nonnegative() })).optional();

/** 이야기 흐름에서 이 장면의 역할(바로 만들기): 훅 · 기(상황) · 승(전개) · 전(갈등 고조·반전) · 결(진실·해소) */
export const BEATS = ['hook', 'setup', 'rise', 'turn', 'resolve'] as const;
export type Beat = (typeof BEATS)[number];
export const BEAT_LABELS: Record<Beat, string> = { hook: '훅', setup: '기', rise: '승', turn: '전', resolve: '결' };
const BeatField = z.enum(BEATS).optional();
/** 이 구간 내레이션만 다른 감정으로 읽을 때(예: 명대사 순위 소개는 활기차게). 없으면 프로젝트 감정 */
const VoiceEmotion = z.enum(['calm', 'warm', 'cheerful', 'tense', 'serious']).optional();

const Narrate = z.object({
  id: z.string(),
  type: z.literal('narrate'),
  src: Range,
  narration: z.string().min(1),
  narrationMuted: z.boolean().optional(),
  voiceEmotion: VoiceEmotion,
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
  voiceEmotion: VoiceEmotion,
  caption: z.string().optional(),
  effect: Effect.optional(),
  audio: Audio.optional(),
  fx: FxList,
  sfx: SfxList,
});

/** 스티커 모양: 만화 폭발(burst) · 라벨(tag) · 도장(stamp) · 순위 배지(rank) · 글귀 카드(note, 명대사 해석 한두 줄) */
export const STICKER_KINDS = ['burst', 'tag', 'stamp', 'rank', 'note'] as const;
export type StickerKind = (typeof STICKER_KINDS)[number];
export const StickerSchema = z.object({
  text: z.string().min(1).max(40),
  kind: z.enum(STICKER_KINDS),
  at: num.nonnegative(),
  dur: num.positive(),
  x: z.number().min(0).max(1080),
  y: z.number().min(0).max(1920),
  rotate: z.number().min(-30).max(30).optional(),
}).refine((s) => s.kind === 'note' || s.text.length <= 12, { message: '스티커 글자는 12자까지예요(글귀 카드는 40자)' });
export type Sticker = z.infer<typeof StickerSchema>;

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
  /** 하이라이트 강조 스티커(출력 시간 기준, 초). x·y는 1080×1920 화면의 중심 좌표 */
  stickers: z.array(StickerSchema).optional(),
  /** 내레이션 재생 속도(배). 없으면 AUDIO_LEVELS.narrationSpeed(1.2). 명대사·명장면은 더 빠르게 */
  voiceSpeed: z.number().min(1).max(1.6).optional(),
  /** 영상 종류: 줄거리 요약(recap) · 정보성 명대사(quotes) · 정보성 명장면(scenes) · 재미 요소(fun). 없으면 줄거리 요약 */
  category: z.enum(['recap', 'quotes', 'scenes', 'fun']).optional(),
  /** 명대사 모음집: 순위별 대사·순위표 이름·뜻풀이. 구간·스티커·순위표 시각은 layoutQuotes가 이것과 음성 길이로 다시 맞춘다 */
  quotes: z.object({
    intro: z.string().min(1),
    /** 마무리: 다 찬 순위표와 함께 시청자에게 묻는 멘트 */
    outro: z.string().min(1).optional(),
    items: z.array(z.object({ rank: z.number().int().min(1).max(10), label: z.string().min(1).max(20), explain: z.string().min(1), call: z.string().optional() })).min(1).max(10),
  }).optional(),
  /** 재미 요소(웃긴 장면 모음): 장면별 이름·펀치라인 시각·밈 스티커·한마디. 구간 길이·스티커 시각은 layoutFun이 맞춘다 */
  fun: z.object({
    intro: z.string().min(1),
    outro: z.string().min(1).optional(),
    items: z.array(z.object({ label: z.string().min(1).max(20), punch: num.nonnegative(), sticker: z.string().max(8), quip: z.string().optional() })).min(1).max(10),
  }).optional(),
  /** 순위표(명대사 모음집): items는 채워지는 순서. shows마다 앞에서부터 filled개가 채워진 표를 보여 주고, 마지막 항목이 새로 들어온다 */
  rankBoard: z.object({
    items: z.array(z.object({ rank: z.number().int().min(1).max(10), text: z.string().min(1).max(20) })).min(1).max(10),
    /** settled: 새로 들어오는 항목 없이 다 찬 표(마무리) */
    shows: z.array(z.object({ at: num.nonnegative(), dur: num.positive(), filled: z.number().int().min(0).max(10), settled: z.boolean().optional(),
      /** 곧 나올 순위 줄을 강조(순위 소개) */
      focus: z.number().int().min(1).max(10).optional(),
      /** 끝날 때 강조한 줄 쪽으로 확대되며 사라지고 영상으로 넘어간다 */
      exit: z.literal('zoom').optional() })),
  }).optional(),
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
    /** 오프닝 방식: 필름 띠가 지나간 뒤 코너 배지(band, 기본) · 처음부터 코너 배지만(badge, 띠·오프닝 음악 없음) */
    introStyle: z.enum(['band', 'badge']).optional(),
    endCard: z.boolean(),
    /** 엔딩 카드 내레이션(좋아요·구독 부탁) 음성 */
    voice: z.object({ file: z.string(), durationMs: z.number().nonnegative(), textHash: z.string() }).optional(),
    /** 채널 엔딩 음악(마지막 장면부터 엔딩 카드까지) */
    outro: z.string().optional(),
    /** 채널 오프닝 음악(훅 동안 깔리고, hitSec의 큰 한 방이 필름 띠와 맞게) */
    introMusic: z.object({ file: z.string(), hitSec: z.number().nonnegative() }).optional(),
  }).optional(),
  /** 작품 포스터(프로젝트 폴더 기준, aspect = 너비/높이). at·dur(출력 초) 동안 영상 칸에 포스터 소개 화면을 그린다(명대사 소개) */
  workPoster: z.object({ file: z.string(), aspect: z.number().positive(), year: z.string().max(10).optional(), at: num.nonnegative().optional(), dur: num.positive().optional() }).optional(),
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
