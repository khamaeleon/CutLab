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

/** 친구로 요청을 보내는 가짜 JWT 검증기와 헤더(Cloudflare Access를 흉내 낸다). */
export const fakeVerify = async (t: string) => {
  if (!t.startsWith('ok:')) throw new Error('bad');
  return { email: t.slice(3) };
};
export const friendHeaders = (email = 'friend@x.com') => ({
  host: 'cutlab.example.com', 'cf-ray': 'x', 'cf-connecting-ip': '1.2.3.4', 'cf-access-jwt-assertion': `ok:${email}`,
});
