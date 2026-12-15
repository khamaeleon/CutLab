import { analyze } from './ai/analyze';
import { generateMetadata } from './ai/metadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { assemble } from './media/assemble';
import { preprocess } from './media/preprocess';
import * as store from './store';
import { transcribe, transcribeLong } from './stt/transcribe';
import { narrateAll } from './tts/narrate';
import type { VoiceProvider } from './tts/types';

/** 업로드 후 초안까지: 전처리 → 대사 인식 → 분석 → 음성 → 설명란. 이미 끝난 단계는 건너뛴다(재시도용). */
export async function runPipeline(id: string, voice: VoiceProvider): Promise<void> {
  const step = async (status: store.ProjectStatus, label: string, fn: () => Promise<unknown>) => {
    await store.updateProject(id, { status, error: undefined });
    try {
      await fn();
    } catch (e) {
      const p = await store.getProject(id);
      if (p.status !== 'error') await store.updateProject(id, { status: 'error', error: `${label} 실패: ${(e as Error).message}` });
      throw e;
    }
  };
  try {
    const p = await store.getProject(id);
    if (p.clips?.length && !existsSync(join(store.projectDir(id), p.sourceFile))) {
      await step('preprocessing', '클립 이어붙이기', () => assemble(id));
    }
    if (!(await store.loadJson(id, 'preprocess.json'))) await step('preprocessing', '전처리', () => preprocess(id));
    if (!(await store.loadJson(id, 'utterances.json'))) await step('transcribing', '대사 인식', () => p.editingPreset === 'reference-story' ? transcribeLong(id) : transcribe(id));
    if (!(await store.loadTimeline(id))) await step('analyzing', '장면 분석', () => analyze(id));
    await step('voicing', '음성 생성', () => narrateAll(id, voice));
    // 번역판은 번역된 설명란을 이미 갖고 있다(한국어로 다시 만들면 덮어써짐)
    if (!(p.translatedFrom && (await store.loadJson(id, 'metadata.json')))) await generateMetadata(id);
    await store.updateProject(id, { status: 'draft' });
  } catch {
    // 상태와 오류 메시지는 프로젝트에 기록되어 있다.
  }
}

/** 2단계 "다음": 이어붙이기·전처리·대사 인식만 진행한다. 각 단계의 AI 추천은 사용자가 눌렀을 때 실행한다. */
export async function prepare(id: string, _unusedDeps?: unknown): Promise<void> {
  const set = (patch: Partial<store.Project>) => store.updateProject(id, patch);
  try {
    const p = await store.getProject(id);
    if (p.clips?.length && !existsSync(join(store.projectDir(id), p.sourceFile))) {
      await set({ status: 'preprocessing', error: undefined });
      await assemble(id);
    }
    if (!(await store.loadJson(id, 'preprocess.json'))) {
      await set({ status: 'preprocessing', error: undefined });
      await preprocess(id);
    }
    if (!(await store.loadJson(id, 'utterances.json'))) {
      await set({ status: 'transcribing' });
      await transcribe(id);
    }
  } catch (e) {
    await set({ status: 'error', error: `준비 실패: ${(e as Error).message}` });
    return;
  }
  await set({ status: 'setup', error: undefined, suggestError: undefined });
}
