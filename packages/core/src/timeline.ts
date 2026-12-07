import { z } from 'zod';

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
  | 'text-overflow';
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
const Effect = z.object({ zoomTo: RectSchema.optional() }).strict();

const Narrate = z.object({
  id: z.string(),
  type: z.literal('narrate'),
  src: Range,
  narration: z.string().min(1),
  caption: z.string().optional(),
  effect: Effect.optional(),
  audio: Audio.optional(),
});
const Dialogue = z
  .object({
    id: z.string(),
    type: z.literal('dialogue'),
    src: Range,
    caption: z.string().optional(),
    effect: Effect.optional(),
  })
  .strict();
const Freeze = z.object({
  id: z.string(),
  type: z.literal('freeze'),
  src: num.nonnegative(),
  dur: num.positive(),
  narration: z.string().optional(),
  caption: z.string().optional(),
  effect: Effect.optional(),
  audio: Audio.optional(),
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
  /** 목표 길이(초): 1분·2분·3분 */
  targetSec: z.union([z.literal(60), z.literal(120), z.literal(180)]).optional(),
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
