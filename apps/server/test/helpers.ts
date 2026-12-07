import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** 테스트마다 독립된 CUTLAB_HOME을 만든다. */
export function useTempHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'cutlab-home-'));
  process.env.CUTLAB_HOME = home;
  return home;
}

export const work = { title: '테스트 작품', characters: [{ name: '백기태', note: '중앙정보부 요원' }] };
