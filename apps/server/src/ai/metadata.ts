import type { FormatId, Timeline, WorkInfo } from '@cutlab/core';
import { loadConfig } from '../config';
import { textCost } from '../cost';
import { openaiClient } from '../stt/transcribe';
import * as store from '../store';
import type { Attribution } from '../library';

export const AI_DISCLOSURE = '이 영상은 크리에이터가 직접 기획·구성했으며, 내레이션·자막 일부에 AI 도구를 보조로 사용했습니다.';

function sourcesBlock(sources: Attribution[]): string[] {
  if (!sources.length) return [];
  const lines = ['', '──────────'];
  for (const s of sources) {
    lines.push(`원본 영화: ${s.title}${s.year ? ` (${s.year})` : ''}${s.creator ? ` · ${s.creator}` : ''}`);
    lines.push(`출처: ${s.sourceName} · ${s.sourceUrl}`);
    lines.push(`라이선스: ${s.license}${s.licenseUrl ? ` (${s.licenseUrl})` : ''}`);
  }
  lines.push('원본 영상을 편집하고 한국어 해설을 더해 새로 구성했습니다.');
  if (sources.some((s) => /BY-SA/i.test(s.license))) lines.push('이 영상도 원본과 같은 CC BY-SA 라이선스로 공개합니다.');
  lines.push('──────────');
  return lines;
}

export type Metadata = { title: string; description: string; hashtags: string[] };
type ResponsesClient = { responses: { create: (args: any) => Promise<{ output_text?: string; usage?: any }> } };

const tag = (s: string) => `#${s.replace(/\s+/g, '')}`;

/** 참고 채널 설명란 형식. 입력이 없는 줄은 뺀다. */
export function buildDescription(format: FormatId, w: WorkInfo, summary: string, sources: Attribution[] = []): string {
  const cast = w.cast?.filter(Boolean) ?? [];
  if (format === 'story-recap') {
    return [
      w.title,
      w.platforms?.length ? w.platforms.join(', ') : null,
      '',
      summary,
      cast.length ? '' : null,
      cast.length ? cast.map(tag).join(' ') : null,
      ...sourcesBlock(sources),
      '',
      AI_DISCLOSURE,
    ]
      .filter((l) => l !== null)
      .join('\n');
  }
  return [
    `${w.title}${w.year ? ` (${w.year})` : ''}`,
    w.director ? `감독: ${w.director}` : null,
    cast.length ? `출연: ${cast.join(', ')}` : null,
    w.platforms?.length ? '' : null,
    w.platforms?.length ? `시청가능플랫폼: ${w.platforms.join(', ')}` : null,
    '',
    summary,
    ...sourcesBlock(sources),
    '',
    AI_DISCLOSURE,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'hashtags'],
  properties: { summary: { type: 'string' }, hashtags: { type: 'array', items: { type: 'string' } } },
};

/** 설명란 초안: 줄거리 요약(내레이션 기반)과 해시태그만 AI로, 나머지는 입력값으로 조립. */
export async function generateMetadata(id: string, deps: { client?: ResponsesClient } = {}): Promise<Metadata> {
  const p = await store.getProject(id);
  const t = (await store.loadTimeline(id)) as Timeline;
  const narration = t.segments.map((s) => ('narration' in s ? s.narration : '')).filter(Boolean).join(' ');
  let summary = p.work.synopsis ?? '';
  let hashtags: string[] = [];
  try {
    const client = deps.client ?? (openaiClient() as unknown as ResponsesClient);
    const model = loadConfig().analysisModel;
    const res = await client.responses.create({
      model,
      input: [
        {
          role: 'user',
          content: `아래 숏츠 내레이션을 바탕으로 유튜브 설명란용 줄거리 요약(2~3문장, 결말 스포일러 없이)과 해시태그 5개(# 없이)를 만들어 주세요. 내레이션에 없는 사실은 쓰지 마세요.\n작품명: ${p.work.title}\n내레이션: ${narration}`,
        },
      ],
      text: { format: { type: 'json_schema', name: 'metadata', strict: true, schema: SCHEMA } },
    });
    await store.addCost(id, textCost(model, res.usage));
    const j = JSON.parse(res.output_text ?? '{}');
    summary = j.summary || summary;
    hashtags = (j.hashtags ?? []).map(String);
  } catch {
    // 설명란은 보조 기능: 실패해도 입력값만으로 만든다.
  }
  const m: Metadata = {
    title: t.title.join(' ').replace(/[\[\]]/g, ''),
    description: buildDescription(t.format, p.work, summary, p.sources ?? []),
    hashtags: [...new Set([...hashtags, p.work.title, '쇼츠'].map((h) => h.replace(/^#/, '').replace(/\s+/g, '')))],
  };
  await store.saveJson(id, 'metadata.json', m);
  return m;
}
