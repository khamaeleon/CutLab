import { z } from 'zod';

/** Structured Outputs(strict) JSON Schema: 모든 필드 필수, 없으면 null. */
export const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['format', 'formatReason', 'title', 'segments'],
  properties: {
    format: { type: 'string', enum: ['story-recap', 'movie-message'] },
    formatReason: { type: 'string' },
    title: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2 },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['type', 'start', 'end', 'narration', 'caption', 'zoomTo'],
        properties: {
          type: { type: 'string', enum: ['narrate', 'dialogue', 'freeze'] },
          start: { type: 'number' },
          end: { type: 'number' },
          narration: { type: ['string', 'null'] },
          caption: { type: ['string', 'null'] },
          zoomTo: { type: ['array', 'null'], items: { type: 'number' }, minItems: 4, maxItems: 4 },
        },
      },
    },
  },
} as const;

export const AnalysisSchema = z.object({
  format: z.enum(['story-recap', 'movie-message']),
  formatReason: z.string(),
  title: z.tuple([z.string(), z.string()]),
  segments: z
    .array(
      z.object({
        type: z.enum(['narrate', 'dialogue', 'freeze']),
        start: z.number(),
        end: z.number(),
        narration: z.string().nullable(),
        caption: z.string().nullable(),
        zoomTo: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(),
      }),
    )
    .min(1),
});
export type Analysis = z.infer<typeof AnalysisSchema>;
