import { z } from 'zod';
import { FX_TYPES, SFX_NAMES, BEATS, MUSIC_MOOD_IDS } from '@cutlab/core';

/** Structured Outputs(strict) JSON Schema: 모든 필드 필수, 없으면 null. */
export const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['format', 'formatReason', 'title', 'musicMood', 'commentCard', 'thumbnail', 'segments'],
  properties: {
    format: { type: 'string', enum: ['story-recap', 'movie-message'] },
    formatReason: { type: 'string' },
    title: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2 },
    /** 배경음악 장르(분위기) */
    musicMood: { type: ['string', 'null'], enum: [...MUSIC_MOOD_IDS, null] },
    commentCard: {
      type: ['object', 'null'],
      additionalProperties: false,
      required: ['text', 'at'],
      properties: { text: { type: 'string' }, at: { type: 'number' } },
    },
    thumbnail: {
      type: ['object', 'null'],
      additionalProperties: false,
      required: ['frameTime', 'line1', 'line2'],
      properties: { frameTime: { type: 'number' }, line1: { type: 'string' }, line2: { type: 'string' } },
    },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['type', 'start', 'end', 'narration', 'caption', 'zoomTo', 'fx', 'sfx', 'beat'],
        properties: {
          type: { type: 'string', enum: ['narrate', 'dialogue', 'freeze'] },
          start: { type: 'number' },
          end: { type: 'number' },
          narration: { type: ['string', 'null'] },
          caption: { type: ['string', 'null'] },
          /** 바로 만들기: 이야기 흐름 역할(그 밖에는 null) */
          beat: { type: ['string', 'null'], enum: [...BEATS, null] },
          zoomTo: { type: ['array', 'null'], items: { type: 'number' }, minItems: 4, maxItems: 4 },
          fx: {
            type: ['array', 'null'],
            items: { type: 'object', additionalProperties: false, required: ['type', 'at'], properties: { type: { type: 'string', enum: [...FX_TYPES] }, at: { type: 'number' } } },
          },
          sfx: {
            type: ['array', 'null'],
            items: { type: 'object', additionalProperties: false, required: ['name', 'at'], properties: { name: { type: 'string', enum: [...SFX_NAMES] }, at: { type: 'number' } } },
          },
        },
      },
    },
  },
} as const;

export const AnalysisSchema = z.object({
  format: z.enum(['story-recap', 'movie-message']),
  formatReason: z.string(),
  title: z.tuple([z.string(), z.string()]),
  /** 알 수 없는 값은 버린다 */
  musicMood: z.string().nullish(),
  commentCard: z.object({ text: z.string(), at: z.number() }).nullish(),
  thumbnail: z.object({ frameTime: z.number(), line1: z.string(), line2: z.string() }).nullish(),
  segments: z
    .array(
      z.object({
        type: z.enum(['narrate', 'dialogue', 'freeze']),
        start: z.number(),
        end: z.number(),
        narration: z.string().nullable(),
        caption: z.string().nullable(),
        beat: z.string().nullish(),
        zoomTo: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(),
        /** 알 수 없는 이름은 sanitize에서 버린다 */
        fx: z.array(z.object({ type: z.string(), at: z.number() })).nullish(),
        sfx: z.array(z.object({ name: z.string(), at: z.number() })).nullish(),
      }),
    )
    .min(1),
});
export type Analysis = z.infer<typeof AnalysisSchema>;
