import { z } from 'zod';
import {
  QUOTES_PROMPT_RULES, QUICK_MUSIC, dropHallucinations, layoutQuotes, quotesSegments, refineWindows, snapToShots, snapToSpeech,
  type QuoteInput, type Segment, type Timeline, type Utterance,
} from '@cutlab/core';
import { loadConfig } from '../config';
import { textCost } from '../cost';
import type { Preprocessed } from '../media/preprocess';
import { openaiClient, refineClips } from '../stt/transcribe';
import * as store from '../store';

type ResponsesClient = { responses: { create: (args: any) => Promise<{ output_text?: string; usage?: any }> } };

const QUOTE_COUNT = 5;

const QuotesSchema = z.object({
  intro: z.string().min(1),
  outro: z.string().min(1),
  quotes: z.array(z.object({
    rank: z.number().int().min(1).max(QUOTE_COUNT),
    start: z.number().nonnegative(),
    end: z.number().positive(),
    label: z.string().min(1),
    explain: z.string().min(1),
    call: z.string(),
  })).min(3),
});

export const QUOTES_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intro', 'outro', 'quotes'],
  properties: {
    intro: { type: 'string' },
    outro: { type: 'string' },
    quotes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['rank', 'start', 'end', 'label', 'explain', 'call'],
        properties: {
          rank: { type: 'integer' },
          start: { type: 'number' },
          end: { type: 'number' },
          label: { type: 'string' },
          explain: { type: 'string' },
          call: { type: 'string' },
        },
      },
    },
  },
} as const;

/** AI가 고른 명대사를 다듬는다: 순위 중복·겹침·너무 긴 구간을 버리고(겹치면 높은 순위를 남긴다), 5위 → 1위 순서로. */
export function cleanQuotes(raw: z.infer<typeof QuotesSchema>['quotes'], duration: number): QuoteInput[] {
  const out: QuoteInput[] = [];
  for (const q of [...raw].sort((a, b) => a.rank - b.rank)) {
    const src: [number, number] = [Math.max(0, q.start), Math.min(duration, q.end)];
    if (!(src[1] - src[0] >= 1) || src[1] - src[0] > 15) continue;
    if (out.some((o) => o.rank === q.rank || (src[0] < o.src[1] && o.src[0] < src[1]))) continue;
    out.push({ rank: q.rank, src, label: q.label.trim().slice(0, 20), explain: q.explain.trim(), ...(q.call?.trim() && { call: q.call.trim() }) });
  }
  return out.reverse();
}

/** 정보성(명대사) 바로 만들기: AI가 대사 목록에서 명대사 TOP 5와 뜻풀이·소개 멘트를 고르고, 순위표 구성으로 타임라인을 만든다. */
export async function analyzeQuotes(id: string, deps: { client?: ResponsesClient; sttClient?: unknown } = {}): Promise<Timeline> {
  const client = deps.client ?? (openaiClient() as unknown as ResponsesClient);
  const cfg = loadConfig();
  const pre = (await store.loadJson<Preprocessed>(id, 'preprocess.json'))!;
  const utterances = dropHallucinations((await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? []);
  const p = await store.getProject(id);
  const user = `작품: ${p.work.title}
원본 길이: ${pre.duration.toFixed(1)}초
원본 대사:
${utterances.map((u) => `[${u.start.toFixed(1)}~${u.end.toFixed(1)}] ${u.text}`).join('\n') || '(대사 없음)'}`;
  let quotes: QuoteInput[] = [];
  let intro = '';
  let outro = '';
  for (let attempt = 0; attempt < 2 && quotes.length < 3; attempt++) {
    const res = await client.responses.create({
      model: cfg.analysisModel,
      input: [
        { role: 'system', content: `당신은 드라마·영화 명대사 숏츠를 만드는 편집자입니다.\n${QUOTES_PROMPT_RULES}` },
        { role: 'user', content: user },
      ],
      text: { format: { type: 'json_schema', name: 'quotes_plan', strict: true, schema: QUOTES_JSON_SCHEMA } },
    });
    await store.addCost(id, textCost(cfg.analysisModel, res.usage));
    try {
      const parsed = QuotesSchema.parse(JSON.parse(res.output_text ?? ''));
      quotes = cleanQuotes(parsed.quotes, pre.duration);
      intro = parsed.intro.trim();
      outro = parsed.outro.trim();
    } catch { /* 한 번 더 요청한다 */ }
  }
  if (quotes.length < 3 || !intro) throw new Error('명대사를 고르지 못했어요. 대사가 충분한 영상인지 확인해 주세요');

  // 고른 대사 장면을 다시 받아 적어 정확한 시각으로, 말이 끊기지 않게·화면 전환에 맞게 장면 끝을 맞춘다
  const dialogue: Segment[] = quotes.map((q, i) => ({ id: `q${i + 1}`, type: 'dialogue', src: q.src }));
  const stt = deps.sttClient ?? (deps.client ? undefined : 'default');
  const lines = stt
    ? await refineClips(id, refineWindows(dialogue, pre.duration), { duration: pre.duration, ...(stt !== 'default' && { client: stt as never }) }).catch(() => utterances)
    : utterances;
  const snapped = snapToShots(snapToSpeech(dialogue, lines, pre.duration), pre.cuts, lines);
  const fixed = quotes.map((q, i) => {
    const s = snapped[i];
    return s && s.type === 'dialogue' ? { ...q, src: s.src } : q;
  });

  const timeline: Timeline = layoutQuotes({
    version: 2,
    editingPreset: 'reference-story',
    category: 'quotes',
    format: 'story-recap',
    title: [`${p.work.title} 명대사`, `[TOP ${fixed.length}]`],
    workTitle: p.work.title,
    musicMood: 'emotional',
    source: { width: pre.crop[2], height: pre.crop[3], duration: pre.duration, crop: pre.crop },
    segments: quotesSegments(intro, fixed, outro || undefined),
    quotes: { intro, ...(outro && { outro }), items: fixed.map((q) => ({ rank: q.rank, label: q.label, explain: q.explain, ...(q.call && { call: q.call }) })) },
    targetSec: 60,
    confirmed: false,
    overrides: [],
    ...(p.style?.layout && { layout: p.style.layout }),
    ...(p.music && { music: { file: p.music.file, ...QUICK_MUSIC } }),
    ...(p.workLogo && { workLogo: p.workLogo }),
    ...(p.workPoster && { workPoster: p.workPoster }),
    // 명대사 모음집은 필름 띠 없이 처음부터 코너 배지
    ...(p.branding && { branding: { ...p.branding, introStyle: 'badge' as const } }),
  });
  await store.saveTimeline(id, timeline);
  await store.updateProject(id, { formatReason: `명대사 ${fixed.length}개를 골랐어요` });
  return timeline;
}
