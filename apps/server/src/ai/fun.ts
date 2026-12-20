import { z } from 'zod';
import {
  FUN_PROMPT_RULES, FUN_VOICE_SPEED, QUICK_MUSIC, dropHallucinations, funSegments, layoutFun, refineWindows, snapToShots, snapToSpeech,
  type FunInput, type Segment, type Timeline, type Utterance,
} from '@cutlab/core';
import { loadConfig } from '../config';
import { textCost } from '../cost';
import type { Preprocessed } from '../media/preprocess';
import { openaiClient, refineClips } from '../stt/transcribe';
import * as store from '../store';
import { keyframeContent } from './quotes';

type ResponsesClient = { responses: { create: (args: any) => Promise<{ output_text?: string; usage?: any }> } };

const FunSchema = z.object({
  intro: z.string().min(1),
  outro: z.string().min(1),
  items: z.array(z.object({
    start: z.number().nonnegative(),
    end: z.number().positive(),
    label: z.string().min(1),
    punch: z.number(),
    sticker: z.string(),
    quip: z.string(),
  })).min(2),
});

export const FUN_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intro', 'outro', 'items'],
  properties: {
    intro: { type: 'string' },
    outro: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['start', 'end', 'label', 'punch', 'sticker', 'quip'],
        properties: {
          start: { type: 'number' },
          end: { type: 'number' },
          label: { type: 'string' },
          punch: { type: 'number' },
          sticker: { type: 'string' },
          quip: { type: 'string' },
        },
      },
    },
  },
} as const;

/** AI가 고른 웃긴 장면을 다듬는다: 너무 짧거나 긴 장면·겹치는 장면을 버리고 원본 시간 순서로, 펀치라인은 장면 안으로. */
export function cleanFun(raw: z.infer<typeof FunSchema>['items'], duration: number): FunInput[] {
  const out: FunInput[] = [];
  for (const it of [...raw].sort((a, b) => a.start - b.start)) {
    const src: [number, number] = [Math.max(0, it.start), Math.min(duration, it.end)];
    const len = src[1] - src[0];
    if (!(len >= 2) || len > 14) continue;
    if (out.some((o) => src[0] < o.src[1] && o.src[0] < src[1])) continue;
    out.push({
      src,
      label: it.label.trim().slice(0, 20),
      punch: Math.max(0, Math.min(Number.isFinite(it.punch) ? it.punch : len / 2, len - 0.3)),
      sticker: it.sticker.trim().slice(0, 8),
      ...(it.quip.trim() && { quip: it.quip.trim() }),
    });
  }
  return out.slice(0, 6);
}

/** 재미 요소 바로 만들기: AI가 대사·장면 그림을 보고 웃긴 장면과 밈 스티커·한마디를 고르고, 장면 모음 타임라인을 만든다. */
export async function analyzeFun(id: string, deps: { client?: ResponsesClient; sttClient?: unknown } = {}): Promise<Timeline> {
  const client = deps.client ?? (openaiClient() as unknown as ResponsesClient);
  const cfg = loadConfig();
  const pre = (await store.loadJson<Preprocessed>(id, 'preprocess.json'))!;
  const utterances = dropHallucinations((await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? []);
  const p = await store.getProject(id);
  const user = `작품: ${p.work.title}
원본 길이: ${pre.duration.toFixed(1)}초
원본 대사:
${utterances.map((u) => `[${u.start.toFixed(1)}~${u.end.toFixed(1)}] ${u.text}`).join('\n') || '(대사 없음)'}
화면 전환 시각(초): ${pre.cuts.map((c) => c.toFixed(1)).join(', ') || '없음'}`;
  const content: unknown[] = [{ type: 'input_text', text: user }, ...(await keyframeContent(pre))];
  let items: FunInput[] = [];
  let intro = '';
  let outro = '';
  for (let attempt = 0; attempt < 2 && items.length < 3; attempt++) {
    const res = await client.responses.create({
      model: cfg.analysisModel,
      input: [
        { role: 'system', content: `당신은 드라마·영화 웃긴 장면 숏츠를 만드는 편집자입니다.\n${FUN_PROMPT_RULES}` },
        { role: 'user', content },
      ],
      text: { format: { type: 'json_schema', name: 'fun_plan', strict: true, schema: FUN_JSON_SCHEMA } },
    });
    await store.addCost(id, textCost(cfg.analysisModel, res.usage));
    try {
      const parsed = FunSchema.parse(JSON.parse(res.output_text ?? ''));
      items = cleanFun(parsed.items, pre.duration);
      intro = parsed.intro.trim();
      outro = parsed.outro.trim();
    } catch { /* 한 번 더 요청한다 */ }
  }
  if (items.length < 3 || !intro) throw new Error('웃긴 장면을 고르지 못했어요. 대사·장면이 충분한 영상인지 확인해 주세요');

  // 고른 장면을 다시 받아 적어 정확한 시각으로, 말이 끊기지 않게·화면 전환에 맞게 장면 끝을 맞춘다(펀치라인 시각은 시작이 옮겨진 만큼 보정)
  const dialogue: Segment[] = items.map((it, i) => ({ id: `k${i + 1}`, type: 'dialogue', src: it.src }));
  const stt = deps.sttClient ?? (deps.client ? undefined : 'default');
  const lines = stt
    ? await refineClips(id, refineWindows(dialogue, pre.duration), { duration: pre.duration, ...(stt !== 'default' && { client: stt as never }) }).catch(() => utterances)
    : utterances;
  const snapped = snapToShots(snapToSpeech(dialogue, lines, pre.duration), pre.cuts, lines);
  const fixed = items.map((it, i) => {
    const s = snapped[i];
    if (!s || s.type !== 'dialogue') return it;
    const shift = it.src[0] - s.src[0];
    return { ...it, src: s.src, punch: Math.max(0, Math.min(it.punch + shift, s.src[1] - s.src[0] - 0.3)) };
  });

  const timeline: Timeline = layoutFun({
    version: 2,
    editingPreset: 'reference-story',
    category: 'fun',
    format: 'story-recap',
    title: [p.work.title, '[빵 터지는 장면 모음]'],
    workTitle: p.work.title,
    musicMood: 'comic',
    source: { width: pre.crop[2], height: pre.crop[3], duration: pre.duration, crop: pre.crop },
    segments: funSegments(intro, fixed, outro || undefined),
    fun: { intro, ...(outro && { outro }), items: fixed.map(({ src: _s, ...rest }) => rest) },
    targetSec: 60,
    voiceSpeed: FUN_VOICE_SPEED,
    confirmed: false,
    overrides: [],
    ...(p.style?.layout && { layout: p.style.layout }),
    ...(p.music && { music: { file: p.music.file, ...QUICK_MUSIC } }),
    ...(p.workLogo && { workLogo: p.workLogo }),
    ...(p.workPoster && { workPoster: p.workPoster }),
    // 재미 요소도 필름 띠 없이 처음부터 코너 배지
    ...(p.branding && { branding: { ...p.branding, introStyle: 'badge' as const } }),
  });
  await store.saveTimeline(id, timeline);
  await store.updateProject(id, { formatReason: `웃긴 장면 ${fixed.length}개를 골랐어요` });
  return timeline;
}
