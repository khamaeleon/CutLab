import { readFile } from 'node:fs/promises';
import { clampExtras, stripEmphasis, trimBreaths, type Extras, type Timeline, type Utterance } from '@cutlab/core';
import { getSettings } from '../settings';
import { loadConfig } from '../config';
import { textCost } from '../cost';
import type { Preprocessed } from '../media/preprocess';
import { openaiClient } from '../stt/transcribe';
import * as store from '../store';
import { systemPrompt, userPrompt } from './prompt';
import { referenceStorySystem, referenceStoryUser } from './reference-story';
import { sanitize } from './sanitize';
import { ANALYSIS_JSON_SCHEMA, AnalysisSchema, type Analysis } from './schema';

type ResponsesClient = { responses: { create: (args: any) => Promise<{ output_text?: string; usage?: any }> } };

async function buildInput(id: string, pre: Preprocessed, utterances: Utterance[], extras: Extras, channelName: string) {
  const p = await store.getProject(id);
  const text = p.editingPreset === 'reference-story' ? referenceStoryUser(p, pre, utterances) : userPrompt({
    prompt: p.prompt,
    work: p.work,
    utterances,
    duration: pre.duration,
    crop: { w: pre.crop[2], h: pre.crop[3] },
    cuts: pre.cuts,
    recentFormats: await store.recentFormats(5, id),
    recentTitles: await store.recentTitles(5, id),
    targetSec: p.targetSec ?? 60,
    style: p.style,
    extras,
    channelName,
    reference: p.reference,
  });
  const content: any[] = [{ type: 'input_text', text }];
  for (const k of pre.keyframes) {
    const b64 = (await readFile(k.file)).toString('base64');
    content.push({ type: 'input_text', text: `[t=${k.t.toFixed(1)}s]` });
    content.push({ type: 'input_image', image_url: `data:image/jpeg;base64,${b64}`, detail: 'low' });
  }
  return [
    { role: 'system', content: p.editingPreset === 'reference-story' ? referenceStorySystem : systemPrompt() },
    { role: 'user', content },
  ];
}

function parse(text: string | undefined): Analysis | null {
  try {
    const r = AnalysisSchema.safeParse(JSON.parse(text ?? ''));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** 장면 분석 → 타임라인 초안 저장. 실패하면 프로젝트를 error로 표시하고 예외를 던진다. */
export async function analyze(id: string, deps: { client?: ResponsesClient } = {}): Promise<Timeline> {
  await store.updateProject(id, { status: 'analyzing', error: undefined });
  try {
    const client = deps.client ?? (openaiClient() as unknown as ResponsesClient);
    const cfg = loadConfig();
    const pre = (await store.loadJson<Preprocessed>(id, 'preprocess.json'))!;
    const utterances = (await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? [];
    const settings = await getSettings();
    const extras = (await store.getProject(id)).style?.extras ?? settings.extras;
    const input = await buildInput(id, pre, utterances, extras, settings.channelName);

    let result: Analysis | null = null;
    for (let attempt = 0; attempt < 2 && !result; attempt++) {
      const res = await client.responses.create({
        model: cfg.analysisModel,
        input,
        text: { format: { type: 'json_schema', name: 'shorts_plan', strict: true, schema: ANALYSIS_JSON_SCHEMA } },
      });
      await store.addCost(id, textCost(cfg.analysisModel, res.usage));
      result = parse(res.output_text);
    }
    if (!result) throw new Error('AI 분석 결과를 해석하지 못했어요. 다시 시도해 주세요');

    const p = await store.getProject(id);
    const planned = sanitize(result.segments, { duration: pre.duration, cropW: pre.crop[2], cropH: pre.crop[3], extras });
    // 원본 대사 구간의 호흡(말 없는 틈)을 잘라 빠르게 만들고, 이어지는 대사는 살짝 확대한다.
    const segments = p.editingPreset ? planned : trimBreaths(planned, utterances);
    if (!extras.fx) for (const s of segments) if ('narration' in s && s.narration) s.narration = stripEmphasis(s.narration);
    const card = extras.commentCard && result.commentCard?.text.trim() ? { text: result.commentCard.text.trim().slice(0, 60), at: Math.max(0, result.commentCard.at), dur: 3 } : undefined;
    const thumb = result.thumbnail && result.thumbnail.line1.trim()
      ? { frameTime: Math.min(Math.max(0, result.thumbnail.frameTime), pre.duration), text: [result.thumbnail.line1.trim(), result.thumbnail.line2.trim()] as [string, string] }
      : undefined;
    if (!segments.length) throw new Error('AI 분석 결과에 쓸 수 있는 구간이 없어요. 다시 시도해 주세요');
    const timeline: Timeline = clampExtras({
      version: 2,
      ...(p.editingPreset && { editingPreset: p.editingPreset }),
      format: p.editingPreset === 'reference-story' ? 'story-recap' : result.format,
      title: result.title as [string, string],
      workTitle: p.work.title,
      source: { width: pre.crop[2], height: pre.crop[3], duration: pre.duration, crop: pre.crop },
      segments,
      ...(p.style?.narrationMode && { narrationMode: p.style.narrationMode }),
      targetSec: p.targetSec ?? 60,
      confirmed: false,
      overrides: [],
      ...(card && { commentCard: card }),
      ...(p.style?.layout && { layout: p.style.layout }),
      ...(thumb && { thumbnail: thumb }),
    });
    await store.saveTimeline(id, timeline);
    await store.updateProject(id, { formatReason: result.formatReason });
    return timeline;
  } catch (e) {
    await store.updateProject(id, { status: 'error', error: (e as Error).message });
    throw e;
  }
}
