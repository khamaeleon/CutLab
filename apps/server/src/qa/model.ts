import { loadConfig } from '../config';
import { textCost } from '../cost';
import * as store from '../store';

export type ResponsesClient = { responses: { create: (args: any) => Promise<{ output_text?: string; usage?: any }> } };

/** Structured Outputs로 issues 배열을 받는다. 비용은 프로젝트에 더한다. 해석 실패는 예외. */
export async function askIssues<T>(id: string, client: ResponsesClient, input: any[], itemSchema: object, name: string): Promise<{ issues: T[]; cost: number }> {
  const model = loadConfig().analysisModel;
  const res = await client.responses.create({
    model,
    input,
    text: {
      format: {
        type: 'json_schema', name, strict: true,
        schema: { type: 'object', additionalProperties: false, required: ['issues'], properties: { issues: { type: 'array', items: itemSchema } } },
      },
    },
  });
  const cost = textCost(model, res.usage);
  await store.addCost(id, cost);
  const j = JSON.parse(res.output_text ?? '');
  if (!Array.isArray(j?.issues)) throw new Error('AI 응답 형식이 달라요');
  return { issues: j.issues as T[], cost };
}
