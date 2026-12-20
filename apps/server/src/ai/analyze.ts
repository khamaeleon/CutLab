import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assignTransitions, isMusicMood, refineWindows, snapToShots, snapToSpeech, QUICK_MUSIC, QUICK_PLANS, applyTextFixes, clampExtras, stripEmphasis, trimBreaths, type Extras, type QuickPlan, type Segment, type Timeline, type Utterance } from '@cutlab/core';
import { audioDurationMs } from '../media/probe';
import { normalizeVoice, presetVoiceHash } from '../tts/narrate';
import { getSettings } from '../settings';
import { loadConfig } from '../config';
import { textCost } from '../cost';
import type { Preprocessed } from '../media/preprocess';
import { openaiClient } from '../stt/transcribe';
import { QUICK_ASSETS } from './quick-assets';
import { refineClips } from '../stt/transcribe';
import * as store from '../store';
import { systemPrompt, userPrompt } from './prompt';
import { quickTargetSec, referenceSystemFor, referenceStoryUser } from './reference-story';
import { beatProblems, fitQuickSegments, QUICK_LIMITS } from './quick-fit';
import { sanitize } from './sanitize';
import { analyzeQuotes } from './quotes';
import { analyzeFun } from './fun';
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
    { role: 'system', content: p.editingPreset === 'reference-story' ? referenceSystemFor(p, pre.duration) : systemPrompt() },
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
type SttClient = Parameters<typeof refineClips>[2] extends infer D ? D extends { client?: infer C } ? C : never : never;

/** 고른 장면을 다시 받아 적을 음성 인식 클라이언트: 넘겨받았으면 그것, 진짜 AI로 분석할 때만 기본값(테스트는 건너뜀) */
const sttFor = (deps: { client?: unknown; sttClient?: SttClient }) => deps.sttClient ?? (deps.client ? undefined : 'default');

export async function analyze(id: string, deps: { client?: ResponsesClient; sttClient?: SttClient } = {}): Promise<Timeline> {
  await store.updateProject(id, { status: 'analyzing', error: undefined });
  try {
    const client = deps.client ?? (openaiClient() as unknown as ResponsesClient);
    const cfg = loadConfig();
    const pre = (await store.loadJson<Preprocessed>(id, 'preprocess.json'))!;
    const utterances = (await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? [];
    const project = await store.getProject(id);
    // 정보성(명대사·명장면)은 순위표 TOP 5 구성으로
    if (project.category === 'fun') return await analyzeFun(id, { ...(deps.client && { client: deps.client }), ...(deps.sttClient && { sttClient: deps.sttClient }) });
    if (project.category === 'quotes' || project.category === 'scenes') return await analyzeQuotes(id, { ...(deps.client && { client: deps.client }), ...(deps.sttClient && { sttClient: deps.sttClient }) });
    const plan = project.quickPlan ? QUICK_PLANS.find((x) => x.id === project.quickPlan) : undefined;
    if (plan) return await fromPlan(id, plan, pre, utterances, sttFor(deps));
    const settings = await getSettings();
    const extras = project.style?.extras ?? settings.extras;
    const input = await buildInput(id, pre, utterances, extras, settings.channelName);

    const ask = async (messages: unknown[]) => {
      const res = await client.responses.create({
        model: cfg.analysisModel,
        input: messages,
        text: { format: { type: 'json_schema', name: 'shorts_plan', strict: true, schema: ANALYSIS_JSON_SCHEMA } },
      });
      await store.addCost(id, textCost(cfg.analysisModel, res.usage));
      return { text: res.output_text, result: parse(res.output_text) };
    };
    let result: Analysis | null = null;
    let answer: string | undefined;
    for (let attempt = 0; attempt < 2 && !result; attempt++) ({ text: answer, result } = await ask(input));
    if (!result) throw new Error('AI 분석 결과를 해석하지 못했어요. 다시 시도해 주세요');

    const p = await store.getProject(id);
    const quick = p.editingPreset === 'reference-story';
    const target = quickTargetSec(pre.duration, p.recipe?.targetSec);
    // 바로 만들기: 목표 길이를 크게 벗어나면 이유를 알려 주고 한 번 더 요청한다(그래도 길면 아래 보정이 맞춘다).
    const rawTotal = result.segments.reduce((t, x) => t + Math.max(0, x.end - x.start), 0);
    // 바로 만들기(레시피 없음)는 3분까지 괜찮으니 그보다 길 때만, 레시피는 목표의 1.5배를 넘을 때 다시 요청한다
    const retryOver = p.recipe ? target * QUICK_RETRY_RATIO : QUICK_LIMITS.quickMaxSec;
    // 바로 만들기(레시피 없음)는 기승전결도 점검한다. 길이·흐름 문제를 함께 알려 주고 한 번만 다시 요청한다.
    const sanitizeOpts = { duration: pre.duration, cropW: pre.crop[2], cropH: pre.crop[3], extras, keepOrder: quick };
    const story = quick && !p.recipe ? beatProblems(sanitize(result.segments, sanitizeOpts)) : [];
    if (quick && (rawTotal > retryOver || story.length)) {
      const feedback = [rawTotal > retryOver ? lengthFeedback(rawTotal, target) : '', story.length ? storyFeedback(story) : ''].filter(Boolean).join('\n');
      const retry = await ask([...input, { role: 'assistant', content: answer ?? '' }, { role: 'user', content: feedback }]);
      // 다시 받은 결과가 흐름을 더 잘 지키면(또는 길이 문제만 있었으면) 그것을 쓴다
      if (retry.result && (!story.length || beatProblems(sanitize(retry.result.segments, sanitizeOpts)).length <= story.length)) result = retry.result;
    }
    const planned = sanitize(result.segments, { duration: pre.duration, cropW: pre.crop[2], cropH: pre.crop[3], extras, keepOrder: quick });
    // 바로 만들기는 구간·전체 길이를 목표에 맞추고, 그 밖에는 원본 대사 구간의 호흡(말 없는 틈)을 잘라 빠르게 만든다.
    const fitted = quick ? fitQuickSegments(planned, utterances, target, p.recipe ? { maxDialogue: Math.max(3, p.recipe.avgCutSec * 2) } : { maxTotal: QUICK_LIMITS.quickMaxSec }) : p.editingPreset ? planned : trimBreaths(planned, utterances);
    // 바로 만들기는 고른 대사 장면과 그 앞뒤(늘릴 수 있는 만큼)를 다시 받아 적어 대사 시각·빠진 대사를 바로잡고(모든 대사에 제때 자막),
    // 그 정확한 시각으로 말하는 도중에 잘리지 않게 장면 끝을 맞춘 뒤, 다른 화면이 번쩍 비치지 않게 원본 화면 전환 시각에도 맞춘다.
    // 내레이션 장면은 대사가 없어 다시 받아 적으면 음악·울음을 엉뚱한 글자로 적으니 넣지 않는다.
    const stt = quick ? sttFor(deps) : undefined;
    const lines = stt ? await refineClips(id, refineWindows(fitted, pre.duration), { duration: pre.duration, ...(stt !== 'default' && { client: stt }) }).catch(() => utterances) : utterances;
    const snapped = quick ? snapToShots(snapToSpeech(fitted, lines, pre.duration), pre.cuts, lines) : fitted;
    // 바로 만들기(레시피 제외)는 컷마다 상황에 맞는 전환 효과를 자동으로 고른다
    const segments = quick && !p.recipe ? assignTransitions(snapped, { introBand: !!p.branding?.intro }) : snapped;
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
      ...(isMusicMood(result.musicMood) && { musicMood: result.musicMood }),
      source: { width: pre.crop[2], height: pre.crop[3], duration: pre.duration, crop: pre.crop },
      segments,
      ...(p.style?.narrationMode && { narrationMode: p.style.narrationMode }),
      targetSec: p.targetSec ?? 60,
      confirmed: false,
      overrides: [],
      ...(card && { commentCard: card }),
      ...(p.style?.layout && { layout: p.style.layout }),
      ...(p.music && { music: { file: p.music.file, ...QUICK_MUSIC } }),
      ...(p.workLogo && { workLogo: p.workLogo }),
      ...(p.branding && { branding: p.branding }),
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


/** 저장된 편집표로 타임라인을 만든다(AI 호출 없음). 자막 표기를 교정하고, 미리 만든 내레이션 음성을 넣는다. */
async function fromPlan(id: string, plan: QuickPlan, pre: Preprocessed, utterances: Utterance[], stt?: SttClient | 'default'): Promise<Timeline> {
  const p = await store.getProject(id);
  await store.saveJson(id, 'utterances.json', utterances.map((u) => ({ ...u, text: applyTextFixes(u.text, plan.textFixes) })));
  const dir = store.projectDir(id);
  await mkdir(join(dir, 'audio'), { recursive: true });
  const segments: Segment[] = [];
  for (const [i, s] of plan.segments.entries()) {
    const sid = `s${i + 1}`;
    const src: [number, number] = [Math.min(s.src[0], pre.duration), Math.min(s.src[1], pre.duration)];
    if (s.type === 'dialogue') {
      segments.push({ id: sid, type: 'dialogue', src, ...(s.beat && { beat: s.beat }) });
      continue;
    }
    let audio: { file: string; durationMs: number; textHash: string } | undefined;
    if (s.voiceFile) {
      const file = `audio/${sid}-preset.mp3`;
      await copyFile(join(QUICK_ASSETS, s.voiceFile), join(dir, file));
      await normalizeVoice(join(dir, file));
      audio = { file, durationMs: await audioDurationMs(join(dir, file)), textHash: presetVoiceHash(stripEmphasis(s.narration)) };
    }
    segments.push({ id: sid, type: 'narrate', src, narration: s.narration, caption: 'auto', ...(s.beat && { beat: s.beat }), ...(audio && { audio }) });
  }
  // 편집표 대사 장면과 그 앞뒤를 정확히 다시 받아 적고(자막 표기 교정도 같이), 그 시각으로 말이 끊기지 않게·화면 전환에 맞게 장면 끝을 맞춘다
  const lines = stt ? await refineClips(id, refineWindows(segments, pre.duration), { duration: pre.duration, fix: (t) => applyTextFixes(t, plan.textFixes), ...(stt !== 'default' && { client: stt }) }).catch(() => utterances) : utterances;
  const snapped = snapToShots(snapToSpeech(segments, lines, pre.duration), pre.cuts, lines);
  const timeline: Timeline = {
    version: 2,
    editingPreset: 'reference-story',
    format: 'story-recap',
    title: plan.title,
    workTitle: p.work.title,
    ...(plan.musicMood && { musicMood: plan.musicMood }),
    source: { width: pre.crop[2], height: pre.crop[3], duration: pre.duration, crop: pre.crop },
    segments: assignTransitions(snapped, { introBand: !!p.branding?.intro }),
    targetSec: p.targetSec ?? 120,
    confirmed: false,
    overrides: [],
    ...(p.style?.layout && { layout: p.style.layout }),
    ...(p.music && { music: { file: p.music.file, ...QUICK_MUSIC } }),
    ...(p.workLogo && { workLogo: p.workLogo }),
    ...(p.branding && { branding: p.branding }),
  };
  await store.saveTimeline(id, timeline);
  await store.updateProject(id, { formatReason: `저장된 편집표(${plan.label})로 만들었어요` });
  return timeline;
}

/** 바로 만들기에서 AI 결과가 목표의 이 배수를 넘으면 한 번 더 요청한다 */
const QUICK_RETRY_RATIO = 1.5;

const storyFeedback = (problems: string[]) =>
  `방금 결과의 이야기 흐름에 문제가 있습니다: ${problems.join(', ')}. ` +
  '본편 대사 장면에 기(setup)·승(rise)·전(turn)·결(resolve)이 각각 한 장면 이상 이 순서로 나오고, 마지막 대사 장면은 원본 후반부의 결말(resolve)이 되도록 beat를 적어 처음부터 다시 만드세요.';

const lengthFeedback = (total: number, target: number) =>
  `방금 결과의 전체 길이가 ${Math.round(total)}초로 목표 ${target}초보다 훨씬 깁니다. 편집 규칙을 다시 지켜 주세요: ` +
  `각 대사 장면은 대사가 끝나는 지점까지 3~10초, 내레이션 장면은 정확히 2개(각 5~9초), 전체 ${target}초 안팎. 같은 형식으로 처음부터 다시 만드세요.`;
