import { existsSync } from 'node:fs';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { QUICK_MUSIC, stripEmphasis, totalDuration, type Timeline } from '@cutlab/core';
import { loadConfig } from '../config';
import * as store from '../store';

const API = 'https://api.elevenlabs.io/v1/music';
/** ElevenLabs 음악 API 요금(분당, USD). https://elevenlabs.io/pricing/api */
export const MUSIC_USD_PER_MIN = 0.15;
export const AUTO_MUSIC_FILE = 'music-auto.mp3';
export const AUTO_MUSIC_NAME = '자동 배경음악';

/** 영상 제목과 내레이션으로 분위기를 짐작하게 하는 음악 지시문. 가사 없는 연주곡, 내레이션 밑에 깔리는 배경용. */
export function musicPrompt(t: Timeline): string {
  const title = t.title.map((x) => stripEmphasis(x)).join(' ');
  const story = t.segments.flatMap((s) => ('narration' in s && s.narration ? [stripEmphasis(s.narration)] : [])).join(' ');
  return [
    'Instrumental background score for a short vertical video recapping a Korean drama scene.',
    'Pick the genre, tempo and mood that fit the story below (e.g. tense, emotional, uplifting, comic).',
    'Keep it subtle and steady so it sits under spoken narration and dialogue: no vocals, no sudden drops or loud hits, consistent energy to the end.',
    `Title: ${title.slice(0, 80)}`,
    story ? `Story: ${story.slice(0, 600)}` : '',
  ].filter(Boolean).join('\n');
}

/** ElevenLabs로 곡을 만들어 outFile(mp3)에 저장한다. 실패하면 한국어 사유로 던진다(키 값은 넣지 않음). */
export async function composeMusic(opts: { apiKey: string; prompt: string; lengthMs: number; outFile: string; fetch?: typeof fetch }): Promise<void> {
  const f = opts.fetch ?? fetch;
  const res = await f(`${API}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': opts.apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({ prompt: opts.prompt, music_length_ms: opts.lengthMs, force_instrumental: true }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { detail?: { status?: string; message?: string } };
    if (body.detail?.status === 'missing_permissions') {
      throw new Error('ElevenLabs 키에 음악 생성 권한이 없어요 · ElevenLabs 설정 › API 키에서 「Music Generation」 권한을 켜 주세요');
    }
    const hint = res.status === 401 ? ' · ELEVENLABS_API_KEY를 확인해 주세요' : res.status === 402 || res.status === 403 ? ' · 음악 생성이 되는 요금제인지 확인해 주세요' : res.status === 429 ? ' · 사용량 한도를 넘었어요' : '';
    throw new Error(`ElevenLabs 배경음악 생성 실패 (${res.status})${hint}`);
  }
  await writeFile(opts.outFile, Buffer.from(await res.arrayBuffer()));
}

/**
 * 바로 만들기에서 배경음악을 올리지 않았으면(project.autoMusic) 영상 길이만큼 곡을 만들어 깐다.
 * 이미 음악이 있으면(다시 시도 등) 새로 만들지 않는다. 실패해도 영상 제작은 음악 없이 계속한다.
 */
export async function addAutoMusic(id: string, deps: { fetch?: typeof fetch } = {}): Promise<void> {
  const p = await store.getProject(id);
  const apiKey = loadConfig().elevenlabsKey;
  const t = await store.loadTimeline(id);
  if (!p.autoMusic || !apiKey || !t || t.music) return;
  const sec = totalDuration(t);
  const lengthMs = Math.min(600_000, Math.max(3_000, Math.ceil(sec * 1000) + 1000));
  // 만드는 동안(30초~1분) 화면이 계속 진행 중으로 보이게 한다.
  await store.updateProject(id, { status: 'composing' });
  try {
    await composeMusic({ apiKey, prompt: musicPrompt(t), lengthMs, outFile: join(store.projectDir(id), AUTO_MUSIC_FILE), fetch: deps.fetch });
    await store.addCost(id, (lengthMs / 60_000) * MUSIC_USD_PER_MIN);
    await store.updateProject(id, { music: { file: AUTO_MUSIC_FILE, name: AUTO_MUSIC_NAME }, musicError: undefined });
    await store.saveTimeline(id, { ...t, music: { file: AUTO_MUSIC_FILE, ...QUICK_MUSIC } });
  } catch (e) {
    await store.updateProject(id, { musicError: (e as Error).message });
  } finally {
    await store.updateProject(id, { status: p.status });
  }
}

/** 채널 엔딩 음악: 설정 폴더에 한 번 만들어 두고 모든 영상에 쓴다 */
export const OUTRO_FILE = 'channel-outro.mp3';
export const OUTRO_MS = 10_000;
export const OUTRO_PROMPT = [
  'Short instrumental outro sting for the end of a movie-scene recap shorts channel (10 seconds).',
  'Warm, cinematic and uplifting: gently builds for about 4 seconds, then resolves to a satisfying final chord around 6 seconds and rings out to silence.',
  'No vocals, no speech, nothing harsh; it should sit under a short spoken call to like and subscribe.',
].join('\n');

/**
 * 엔딩 카드가 켜진 프로젝트에 채널 엔딩 음악을 넣는다. 설정 폴더에 없으면 ElevenLabs로 한 번 만든다.
 * 키가 없거나 실패하면 엔딩 음악 없이(배경음악만 끝에서 페이드) 계속한다.
 */
export async function addOutro(id: string, deps: { fetch?: typeof fetch; settingsDir?: string } = {}): Promise<void> {
  const t = await store.loadTimeline(id);
  if (!t?.branding?.endCard || t.branding.outro) return;
  const home = deps.settingsDir ?? loadConfig().home;
  const shared = join(home, OUTRO_FILE);
  try {
    if (!existsSync(shared)) {
      const apiKey = loadConfig().elevenlabsKey;
      if (!apiKey) return;
      await mkdir(home, { recursive: true });
      await composeMusic({ apiKey, prompt: OUTRO_PROMPT, lengthMs: OUTRO_MS, outFile: shared, fetch: deps.fetch });
      await store.addCost(id, (OUTRO_MS / 60_000) * MUSIC_USD_PER_MIN);
    }
    await copyFile(shared, join(store.projectDir(id), OUTRO_FILE));
    await store.saveTimeline(id, { ...t, branding: { ...t.branding, outro: OUTRO_FILE } });
  } catch (e) {
    await store.updateProject(id, { musicError: `엔딩 음악: ${(e as Error).message}` });
  }
}
