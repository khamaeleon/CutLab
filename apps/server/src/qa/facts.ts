import type { Timeline, Utterance, WorkInfo } from '@cutlab/core';
import { askIssues, type ResponsesClient } from './model';

/** 내레이션이 대사·작품 정보에 없는 내용을 단정하는지 AI에게 묻는다. */
export async function factsCheck(id: string, t: Timeline, utterances: Utterance[], work: WorkInfo, client: ResponsesClient) {
  const lines = t.segments.filter((s) => 'narration' in s && s.narration).map((s) => `${s.id}: ${(s as { narration: string }).narration}`);
  const text = [
    '숏츠 내레이션을 검수합니다. 아래 근거(원본 대사, 사용자가 입력한 작품 정보)에 없는 사실을 단정하는 문장, 인물 이름을 잘못 쓴 문장만 골라 주세요.',
    '감상·추측임이 드러나는 표현("~같아요", "~아닐까요")은 문제가 아닙니다. 문제가 없으면 빈 배열.',
    '',
    `작품: ${work.title}`,
    `등장인물: ${(work.characters ?? []).map((c) => `${c.name}(${c.note})`).join(', ') || '입력 없음'}`,
    `줄거리 메모: ${work.synopsis || '입력 없음'}`,
    `원본 대사: ${utterances.map((u) => u.text).join(' / ') || '없음'}`,
    '',
    '내레이션:',
    ...lines,
  ].join('\n');
  return askIssues<{ segment: string; message: string }>(
    id, client, [{ role: 'user', content: [{ type: 'input_text', text }] }],
    { type: 'object', additionalProperties: false, required: ['segment', 'message'], properties: { segment: { type: 'string' }, message: { type: 'string' } } },
    'qa_facts',
  );
}
