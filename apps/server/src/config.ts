import { config as loadEnv } from 'dotenv';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** .env 값을 셸 환경 변수보다 우선한다(셸에 빈 OPENAI_API_KEY가 있어도 .env가 이긴다). */
export function loadEnvFile(path: string): void {
  loadEnv({ path, override: true, quiet: true });
}

// 어느 폴더에서 실행하든 저장소 루트의 .env를 읽는다.
loadEnvFile(join(dirname(fileURLToPath(import.meta.url)), '../../../.env'));
import type { FormatId } from '@cutlab/core';
import { currentUser, type User } from './context';

export type Config = {
  home: string;
  openaiKey?: string;
  anthropicKey?: string;
  geminiKey?: string;
  tmdbAccessToken?: string;
  analysisModel: string;
  claudeModel: string;
  geminiModel: string;
  /** 참고 숏츠(유튜브 영상) 분석 모델. 영상 보기는 오래 걸려 빠른 모델을 따로 쓴다 */
  geminiVideoModel: string;
  sttModel: string;
  ttsModel: string;
  /** ElevenLabs(선택). 키가 있으면 성우 목록에 ElevenLabs 목소리가 추가된다 */
  elevenlabsKey?: string;
  elevenlabsModel: string;
  voices: Record<FormatId, string>;
  port: number;
};

export const expand = (p: string) => (p.startsWith('~') ? join(homedir(), p.slice(1)) : p);

/** 주인 데이터가 있는 기본 홈. */
export const baseHome = () => expand(process.env.CUTLAB_HOME || '~/ShortsMaker');

/** 사람별 홈: 주인은 기본 홈 그대로, 친구는 users/<slug>. user.id는 반드시 slugForEmail에서 나온 값이어야 한다(경로 안전). */
export const homeFor = (user: User) => (user.owner ? baseHome() : join(baseHome(), 'users', user.id));

/** 환경 변수는 호출할 때마다 읽는다(테스트에서 CUTLAB_HOME을 바꿀 수 있게). */
export function loadConfig(): Config {
  const e = process.env;
  return {
    home: homeFor(currentUser()),
    openaiKey: e.OPENAI_API_KEY || undefined,
    anthropicKey: e.ANTHROPIC_API_KEY || undefined,
    geminiKey: e.GEMINI_API_KEY || undefined,
    tmdbAccessToken: e.TMDB_API_READ_ACCESS_TOKEN || undefined,
    analysisModel: e.ANALYSIS_MODEL || 'gpt-5.4-mini',
    claudeModel: e.CLAUDE_MODEL || 'claude-sonnet-5',
    geminiModel: e.GEMINI_MODEL || 'gemini-3.8-flash',
    geminiVideoModel: e.GEMINI_VIDEO_MODEL || 'gemini-3.5-flash',
    sttModel: e.STT_MODEL || 'whisper-1',
    ttsModel: e.TTS_MODEL || 'gpt-4o-mini-tts',
    elevenlabsKey: e.ELEVENLABS_API_KEY || undefined,
    elevenlabsModel: e.ELEVENLABS_MODEL || 'eleven_multilingual_v2',
    voices: { 'story-recap': e.TTS_VOICE_RECAP || 'onyx', 'movie-message': e.TTS_VOICE_MESSAGE || 'nova' },
    port: Number(e.PORT || 5178),
  };
}

export const NO_KEY_MESSAGE = 'OPENAI_API_KEY가 설정되지 않았어요';
