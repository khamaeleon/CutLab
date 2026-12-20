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

/** 업로드 정보. titleOptions는 쇼츠 제목 추천(첫째가 기본 제목) */
export type Metadata = { title: string; titleOptions?: string[]; description: string; hashtags: string[] };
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
  required: ['titles', 'summary', 'hashtags'],
  properties: {
    titles: { type: 'array', items: { type: 'string' } },
    summary: { type: 'string' },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
};

/** 쇼츠 제목 최대 글자 수(목록·피드에서 잘리지 않게) */
export const SHORTS_TITLE_MAX = 40;
/** 쇼츠로 올릴 때 늘 붙이는 해시태그 */
const SHORTS_TAGS = ['쇼츠', 'Shorts'];

/** 해시태그 정리: # 빼고 공백 없이, 중복·빈 것 제거, 작품명·쇼츠 태그 포함, 최대 max개 */
export function cleanHashtags(ai: string[], workTitle: string, max = 10): string[] {
  const norm = (h: string) => h.replace(/^#+/, '').replace(/\s+/g, '').replace(/[^\p{L}\p{N}_]/gu, '');
  const out: string[] = [];
  for (const h of [workTitle, ...ai, ...SHORTS_TAGS].map(norm)) if (h && !out.some((x) => x.toLowerCase() === h.toLowerCase())) out.push(h);
  // 쇼츠 태그는 개수 제한에 걸려도 남긴다
  const keep = out.filter((h) => !SHORTS_TAGS.some((x) => x.toLowerCase() === h.toLowerCase())).slice(0, max - SHORTS_TAGS.length);
  return [...keep, ...SHORTS_TAGS];
}

/** 설명란 초안: 줄거리 요약(내레이션 기반)과 해시태그만 AI로, 나머지는 입력값으로 조립. */
export async function generateMetadata(id: string, deps: { client?: ResponsesClient } = {}): Promise<Metadata> {
  const p = await store.getProject(id);
  const t = (await store.loadTimeline(id)) as Timeline;
  const narration = t.segments.map((s) => ('narration' in s ? s.narration : '')).filter(Boolean).join(' ');
  // 훅·결말 대사 몇 줄(제목 후보의 재료). 표시용 자막과 같은 원본 대사
  const lines = ((await store.loadJson<Array<{ start: number; end: number; text: string }>>(id, 'utterances.json')) ?? []);
  const dialogue = t.segments.filter((s) => s.type === 'dialogue').slice(0, 12)
    .map((s) => lines.filter((u) => s.type === 'dialogue' && u.end > s.src[0] && u.start < s.src[1]).map((u) => u.text).join(' '))
    .filter(Boolean).join(' / ').slice(0, 1200);
  const baseTitle = t.title.join(' ').replace(/[\[\]]/g, '');
  let summary = p.work.synopsis ?? '';
  let hashtags: string[] = [];
  let titles: string[] = [];
  try {
    const client = deps.client ?? (openaiClient() as unknown as ResponsesClient);
    const model = loadConfig().analysisModel;
    const res = await client.responses.create({
      model,
      input: [
        {
          role: 'user',
          content: [
            '유튜브 쇼츠로 올릴 영상의 업로드 정보를 만들어 주세요. 아래 영상 제목·내레이션·대사에 없는 사실은 쓰지 마세요.',
            `- titles: 쇼츠 제목 후보 3개. 각 ${SHORTS_TITLE_MAX}자 이내, 첫 화면에서 눌러 보고 싶게 궁금증을 남기되 결말은 밝히지 말고, 낚시성 과장·욕설은 쓰지 마세요. 하나는 작품명을 넣고, 하나는 핵심 대사를 살리세요.`,
            '- summary: 설명란용 줄거리 요약 2~3문장(결말 스포일러 없이).',
            '- hashtags: 해시태그 6~8개(# 없이, 띄어쓰기 없이). 작품명, 장르, 핵심 소재, 등장 인물·단체명처럼 검색에 쓰일 말로.',
            `작품명: ${p.work.title}`,
            `영상 제목: ${baseTitle}`,
            `내레이션: ${narration}`,
            dialogue ? `대사: ${dialogue}` : '',
          ].filter(Boolean).join('\n'),
        },
      ],
      text: { format: { type: 'json_schema', name: 'metadata', strict: true, schema: SCHEMA } },
    });
    await store.addCost(id, textCost(model, res.usage));
    const j = JSON.parse(res.output_text ?? '{}');
    summary = j.summary || summary;
    hashtags = (j.hashtags ?? []).map(String);
    titles = (j.titles ?? []).map((x: unknown) => String(x).replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim()).filter((x: string) => x && x.length <= SHORTS_TITLE_MAX + 10);
  } catch {
    // 설명란은 보조 기능: 실패해도 입력값만으로 만든다.
  }
  const titleOptions = [...new Set([baseTitle, ...titles])].slice(0, 4);
  const m: Metadata = {
    title: baseTitle,
    titleOptions,
    description: buildDescription(t.format, p.work, summary, p.sources ?? []),
    hashtags: cleanHashtags(hashtags, p.work.title),
  };
  await store.saveJson(id, 'metadata.json', m);
  return m;
}
