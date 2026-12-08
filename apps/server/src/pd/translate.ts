import { loadConfig } from '../config';
import { openaiClient } from '../stt/transcribe';

type ResponsesClient = { responses: { create: (args: any) => Promise<{ output_text?: string }> } };

/** 한글 검색어만 영어 키워드로 바꾼다(퍼블릭 도메인 자료는 영어 제목이 대부분). */
export async function toEnglishQuery(q: string, client?: ResponsesClient): Promise<string> {
  if (!/[가-힣]/.test(q)) return q.trim();
  const c = client ?? (openaiClient() as unknown as ResponsesClient);
  const res = await c.responses.create({
    model: loadConfig().analysisModel,
    input: `다음 한국어 검색어를 인터넷 아카이브·위키미디어에서 고전 영화를 찾기 위한 영어 검색 키워드로 바꿔 주세요. 키워드만 한 줄로 답하세요.\n검색어: ${q}`,
  });
  return (res.output_text ?? '').trim().split('\n')[0].replace(/^["']|["']$/g, '') || q;
}
