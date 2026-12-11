import { existsSync } from 'node:fs';
import { copyFile, link } from 'node:fs/promises';
import { join } from 'node:path';
import { LANGS, segmentDuration, type Lang, type Segment, type Timeline, type Utterance } from '@cutlab/core';
import { loadConfig } from './config';
import { textCost } from './cost';
import type { Metadata } from './ai/metadata';
import { openaiClient } from './stt/transcribe';
import * as store from './store';
import { narrateAll } from './tts/narrate';
import type { VoiceProvider } from './tts/types';

type ResponsesClient = { responses: { create: (args: any) => Promise<{ output_text?: string; usage?: any }> } };
export type TranslateDeps = { client?: ResponsesClient; voice: VoiceProvider };

/** 큰 원본은 복사하지 않고 하드링크(안 되면 복사). */
async function share(from: string, to: string) {
  if (!existsSync(from)) return;
  try {
    await link(from, to);
  } catch {
    await copyFile(from, to);
  }
}

/** 말하는 속도 기준 1초당 글자 수(대략) */
const CHARS_PER_SEC: Record<Exclude<Lang, 'ko'>, number> = { en: 15, es: 14, ja: 7, zh: 5 };
type Item = { text: string; maxChars?: number };

async function translateAll(id: string, client: ResponsesClient, lang: Lang, items: Item[]): Promise<string[]> {
  if (!items.length) return [];
  const english = LANGS.find((l) => l.id === lang)!.english;
  const model = loadConfig().analysisModel;
  const input = [
    {
      role: 'system',
      content: [
        `You translate Korean YouTube Shorts text into natural, spoken ${english} for native viewers.`,
        '- Return exactly one translation per input item, in the same order.',
        '- Each input is {text, maxChars?}. When maxChars is given the line is narration read aloud over a fixed-length clip: the translation MUST NOT exceed maxChars characters. Prefer short, punchy sentences.',
        '- If an item has a word in [square brackets], keep brackets around the matching translated word (at most one).',
        '- Keep character names as given. Do not add facts. No profanity.',
      ].join('\n'),
    },
    { role: 'user', content: [{ type: 'input_text', text: `Translate these ${items.length} items:\n${JSON.stringify(items)}` }] },
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    const res: { output_text?: string; usage?: any } = await client.responses.create({
      model,
      input,
      text: {
        format: {
          type: 'json_schema', name: 'translation', strict: true,
          schema: { type: 'object', additionalProperties: false, required: ['items'], properties: { items: { type: 'array', items: { type: 'string' } } } },
        },
      },
    });
    await store.addCost(id, textCost(model, res.usage));
    try {
      const out = JSON.parse(res.output_text ?? '').items;
      if (Array.isArray(out) && out.length === items.length && out.every((x: unknown) => typeof x === 'string' && x.trim())) return out.map((x: string) => x.trim());
    } catch {
      /* 다시 시도 */
    }
  }
  throw new Error('번역 결과의 줄 수가 맞지 않아요. 다시 시도해 주세요');
}

/** 번역판을 새 프로젝트로 만든다. 원본 영상은 공유하고, 글자는 번역하고, 음성은 새로 만든다. */
export async function translateProject(id: string, lang: Lang, deps: TranslateDeps, o: { voiceInBackground?: boolean } = {}): Promise<string> {
  if (lang === 'ko' || !LANGS.some((l) => l.id === lang)) throw new Error('번역할 수 없는 언어예요');
  const src = await store.getProject(id);
  const t = await store.loadTimeline(id);
  if (!t) throw new Error('대본이 아직 없어요');
  const client = deps.client ?? (openaiClient() as unknown as ResponsesClient);
  const utterances = (await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? [];
  const meta = await store.loadJson<Metadata>(id, 'metadata.json');

  // 번역할 문자열과, 번역 결과를 넣을 자리를 함께 모은다.
  const next: Timeline = structuredClone({ ...t, language: lang, confirmed: false, overrides: [] });
  const items: Item[] = [];
  const put: Array<(s: string) => void> = [];
  const rate = CHARS_PER_SEC[lang as Exclude<Lang, 'ko'>];
  const add = (text: string | undefined, set: (s: string) => void, seconds?: number) => {
    if (text && text.trim()) {
      items.push(seconds ? { text, maxChars: Math.max(8, Math.round(seconds * rate)) } : { text });
      put.push(set);
    }
  };
  add(next.title[0], (s) => (next.title[0] = s));
  add(next.title[1], (s) => (next.title[1] = s));
  next.segments = next.segments.map((seg) => {
    const { audio: _a, ...rest } = seg as Segment & { audio?: unknown };
    return rest as Segment;
  });
  for (const seg of next.segments as any[]) {
    if (seg.type === 'dialogue') {
      const [a, b] = seg.src as [number, number];
      const heard = utterances.filter((u) => u.end > a && u.start < b).map((u) => u.text).join(' ');
      add(seg.caption || heard, (s) => (seg.caption = s));
      continue;
    }
    add(seg.narration, (s) => (seg.narration = s), segmentDuration(seg));
    if (seg.caption && seg.caption !== 'auto') add(seg.caption, (s) => (seg.caption = s));
  }
  if (next.commentCard) add(next.commentCard.text, (s) => (next.commentCard!.text = s));
  if (next.thumbnail) {
    add(next.thumbnail.text[0], (s) => (next.thumbnail!.text[0] = s));
    add(next.thumbnail.text[1], (s) => (next.thumbnail!.text[1] = s));
  }
  const m: Metadata | null = meta ? structuredClone(meta) : null;
  if (m) {
    add(m.title, (s) => (m.title = s));
    add(m.description, (s) => (m.description = s));
    m.hashtags.forEach((h, i) => add(h, (s) => (m.hashtags[i] = s.replace(/^#/, '').replace(/\s+/g, ''))));
  }
  const out = await translateAll(id, client, lang, items);
  out.forEach((s, i) => put[i](s));

  const created = await store.createProject({
    clips: src.clips ?? [], prompt: src.prompt, work: src.work, targetSec: src.targetSec, style: src.style, sources: src.sources,
  });
  const newId = created.id;
  const from = store.projectDir(id);
  const to = store.projectDir(newId);
  for (const f of [src.sourceFile, 'proxy.mp4', 'preprocess.json', 'utterances.json']) await share(join(from, f), join(to, f));
  await store.updateProject(newId, {
    sourceFile: src.sourceFile, clips: src.clips, translatedFrom: { id, lang }, status: 'voicing',
    titles: next.title, format: src.format, formatReason: src.formatReason,
  });
  await store.saveTimeline(newId, next);
  if (m) await store.saveJson(newId, 'metadata.json', m);

  const voicing = narrateAll(newId, deps.voice);
  if (o.voiceInBackground) void voicing.catch(() => undefined);
  else await voicing;
  return newId;
}
