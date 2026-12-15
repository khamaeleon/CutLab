import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** 테스트마다 독립된 CUTLAB_HOME을 만든다. */
export function useTempHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'cutlab-home-'));
  process.env.CUTLAB_HOME = home;
  // 실제 .env의 ElevenLabs 키로 네트워크에 나가지 않게 한다(필요한 테스트는 직접 넣는다).
  delete process.env.ELEVENLABS_API_KEY;
  return home;
}

export const work = { title: '테스트 작품', characters: [{ name: '백기태', note: '중앙정보부 요원' }] };
