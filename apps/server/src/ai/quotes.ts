import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  QUOTES_PROMPT_RULES, QUOTES_VOICE_SPEED, SCENES_PROMPT_RULES, RANKING_NOUN, QUICK_MUSIC, dropHallucinations, layoutQuotes, quotesSegments, refineWindows, snapToShots, snapToSpeech,
  type QuoteInput, type RankingKind, type Segment, type Timeline, type Utterance,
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

/** 장면 그림(키프레임)을 AI 입력으로(낮은 해상도, [t=초] 표시) */
export async function keyframeContent(pre: Preprocessed): Promise<unknown[]> {
  const out: unknown[] = [];
  for (const k of pre.keyframes) {
    const b64 = await readFile(k.file).then((b) => b.toString('base64')).catch(() => '');
    if (!b64) continue;
    out.push({ type: 'input_text', text: `[t=${k.t.toFixed(1)}s]` }, { type: 'input_image', image_url: `data:image/jpeg;base64,${b64}`, detail: 'low' });
  }
  return out;
}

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

/**
 * 정보성(명대사·명장면) 바로 만들기: AI가 명대사(또는 명장면) TOP 5와 설명·소개 멘트를 고르고, 순위표 구성으로 타임라인을 만든다.
 * 명장면은 대사와 함께 장면 그림(키프레임)도 보고 고른다.
 */
export async function analyzeQuotes(id: string, deps: { client?: ResponsesClient; sttClient?: unknown } = {}): Promise<Timeline> {
  const client = deps.client ?? (openaiClient() as unknown as ResponsesClient);
  const cfg = loadConfig();
  const pre = (await store.loadJson<Preprocessed>(id, 'preprocess.json'))!;
  const utterances = dropHallucinations((await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? []);
  const p = await store.getProject(id);
  const kind: RankingKind = p.category === 'scenes' ? 'scenes' : 'quotes';
  const noun = RANKING_NOUN[kind];
  const user = `작품: ${p.work.title}
원본 길이: ${pre.duration.toFixed(1)}초
원본 대사:
${utterances.map((u) => `[${u.start.toFixed(1)}~${u.end.toFixed(1)}] ${u.text}`).join('\n') || '(대사 없음)'}${kind === 'scenes' ? `\n화면 전환 시각(초): ${pre.cuts.map((c) => c.toFixed(1)).join(', ') || '없음'}` : ''}`;
  // 명장면은 장면 그림도 함께 보낸다(낮은 해상도)
  const content: unknown[] = [{ type: 'input_text', text: user }];
  if (kind === 'scenes') content.push(...(await keyframeContent(pre)));
  let quotes: QuoteInput[] = [];
  let intro = '';
  let outro = '';
  for (let attempt = 0; attempt < 2 && quotes.length < 3; attempt++) {
    const res = await client.responses.create({
      model: cfg.analysisModel,
      input: [
        { role: 'system', content: `당신은 드라마·영화 ${noun} 숏츠를 만드는 편집자입니다.\n${kind === 'scenes' ? SCENES_PROMPT_RULES : QUOTES_PROMPT_RULES}` },
        { role: 'user', content },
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
  if (quotes.length < 3 || !intro) throw new Error(`${noun}을 고르지 못했어요. 대사·장면이 충분한 영상인지 확인해 주세요`);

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
    category: kind,
    format: 'story-recap',
    title: [`${p.work.title} ${noun}`, `[TOP ${fixed.length}]`],
    workTitle: p.work.title,
    musicMood: kind === 'scenes' ? 'tense' : 'emotional',
    source: { width: pre.crop[2], height: pre.crop[3], duration: pre.duration, crop: pre.crop },
    segments: quotesSegments(intro, fixed, outro || undefined),
    quotes: { intro, ...(outro && { outro }), items: fixed.map((q) => ({ rank: q.rank, label: q.label, explain: q.explain, ...(q.call && { call: q.call }) })) },
    targetSec: 60,
    voiceSpeed: QUOTES_VOICE_SPEED,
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
  await store.updateProject(id, { formatReason: `${noun} ${fixed.length}개를 골랐어요` });
  return timeline;
}
