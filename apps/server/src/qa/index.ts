import { join } from 'node:path';
import { cutSpeech, totalDuration, type Utterance } from '@cutlab/core';
import { buildSubtitles } from '@cutlab/templates/src/fit';
import { openaiClient } from '../stt/transcribe';
import * as store from '../store';
import { writeJsonAtomic } from '../util/fs';
import { factsCheck } from './facts';
import { measure, type Measure } from './measure';
import type { ResponsesClient } from './model';
import { visualCheck } from './visual';

export type QaIssue = {
  kind: 'black' | 'silence' | 'loudness' | 'cut' | 'visual' | 'facts' | 'ai-error';
  severity: 'warn' | 'info';
  at?: number;
  segment?: string;
  message: string;
};
export type QaReport = { at: string; measure: Measure; issues: QaIssue[]; costUsd: number };
export type QaDeps = { client?: ResponsesClient };

const s1 = (n: number) => n.toFixed(1);

/** 완성 영상 자동 검수. 결과는 qa.json에 저장하고 렌더링·업로드를 막지 않는다. */
export async function runQa(id: string, deps: QaDeps = {}): Promise<QaReport> {
  const dir = store.projectDir(id);
  const file = join(dir, 'output.mp4');
  const t = (await store.loadTimeline(id))!;
  const project = await store.getProject(id);
  const utterances = (await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? [];
  const m = await measure(file);
  const issues: QaIssue[] = [];
  for (const [a, b] of m.black) issues.push({ kind: 'black', severity: 'warn', at: a, message: `${s1(a)}~${s1(b)}초 화면이 검게 나와요` });
  for (const [a, b] of m.silence) issues.push({ kind: 'silence', severity: 'warn', at: a, message: `${s1(a)}~${s1(b)}초 소리가 거의 없어요` });
  if (m.lufs !== null && m.lufs < -20) issues.push({ kind: 'loudness', severity: 'warn', message: `전체 음량이 작아요(${s1(m.lufs)} LUFS, 권장 -14 근처)` });
  // 장면이 바뀌는 곳에서 대사가 잘리는지(다시 받아 적은 대사 시각 기준)
  for (const c of cutSpeech(t.segments, utterances)) {
    issues.push({ kind: 'cut', severity: 'warn', at: c.at, segment: c.segment, message: `${s1(c.at)}초 장면이 바뀌면서 대사 「${c.text.slice(0, 30)}」가 잘려요` });
  }
  if (m.truePeak !== null && m.truePeak > -1) issues.push({ kind: 'loudness', severity: 'warn', message: `소리가 찢어질 수 있어요(피크 ${s1(m.truePeak)} dBTP)` });

  let client: ResponsesClient | null = deps.client ?? null;
  let costUsd = 0;
  const ai = async (label: string, fn: (c: ResponsesClient) => Promise<{ cost: number }>) => {
    try {
      client ??= openaiClient() as unknown as ResponsesClient;
      costUsd += (await fn(client)).cost;
    } catch (e) {
      issues.push({ kind: 'ai-error', severity: 'info', message: `${label}를 하지 못했어요: ${(e as Error).message}` });
    }
  };
  await ai('AI 화면 검사', async (c) => {
    const r = await visualCheck(id, file, totalDuration(t), buildSubtitles(t, utterances), c);
    for (const i of r.issues) issues.push({ kind: 'visual', severity: 'warn', at: i.at, message: i.message });
    return r;
  });
  await ai('AI 사실 확인', async (c) => {
    const r = await factsCheck(id, t, utterances, project.work, c);
    for (const i of r.issues) issues.push({ kind: 'facts', severity: 'warn', segment: i.segment, message: i.message });
    return r;
  });

  const report: QaReport = { at: new Date().toISOString(), measure: m, issues, costUsd: Math.round(costUsd * 1e6) / 1e6 };
  await writeJsonAtomic(join(dir, 'qa.json'), report);
  return report;
}
