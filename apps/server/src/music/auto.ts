import { existsSync } from 'node:fs';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { execa } from 'execa';
import { DEFAULT_MUSIC_MOOD, MUSIC_MOODS, QUICK_MUSIC, stripEmphasis, totalDuration, type MusicMood, type Timeline } from '@cutlab/core';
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

/** 장르별 배경음악 모음: 설정 폴더 아래 장르마다 한 곡(LIBRARY_SEC초)을 만들어 두고 영상마다 골라 쓴다 */
export const MUSIC_LIBRARY_DIR = 'music-library';
/** 모음 곡 길이(초): 바로 만들기 최대 3분 + 엔딩 카드 + 여유 */
export const LIBRARY_SEC = 200;

/** 장르 곡 지시문: 특정 영상이 아니라 그 장르의 어떤 영상에도 깔 수 있게 */
export function moodPrompt(mood: MusicMood): string {
  return [
    'Instrumental background score for short vertical videos recapping Korean drama and movie scenes.',
    MUSIC_MOODS[mood].prompt,
    'Keep it subtle and steady so it sits under spoken narration and dialogue: no vocals, no sudden drops or loud hits, consistent energy to the end.',
  ].join('\n');
}

/**
 * 바로 만들기에서 배경음악을 올리지 않았으면(project.autoMusic) 분석이 고른 장르(없으면 긴장)의 곡을 깐다.
 * 장르 곡은 설정 폴더의 모음에 없을 때만 한 번 ElevenLabs로 만들고, 다음부터는 그대로 복사해 쓴다.
 * 영상이 모음 곡보다 길면 예전처럼 그 영상 길이로 새로 만든다.
 * 이미 음악이 있으면(다시 시도 등) 손대지 않는다. 실패해도 영상 제작은 음악 없이 계속한다.
 */
export async function addAutoMusic(id: string, deps: { fetch?: typeof fetch; settingsDir?: string } = {}): Promise<void> {
  const p = await store.getProject(id);
  const apiKey = loadConfig().elevenlabsKey;
  const t = await store.loadTimeline(id);
  if (!p.autoMusic || !t || t.music) return;
  const mood = t.musicMood ?? DEFAULT_MUSIC_MOOD;
  const sec = totalDuration(t);
  const outFile = join(store.projectDir(id), AUTO_MUSIC_FILE);
  const libFile = join(deps.settingsDir ?? loadConfig().home, MUSIC_LIBRARY_DIR, `${mood}.mp3`);
  const fromLibrary = sec + 1 <= LIBRARY_SEC;
  if (!(fromLibrary && existsSync(libFile)) && !apiKey) return;
  // 만드는 동안(30초~1분) 화면이 계속 진행 중으로 보이게 한다.
  await store.updateProject(id, { status: 'composing' });
  try {
    if (fromLibrary) {
      if (!existsSync(libFile)) {
        await mkdir(dirname(libFile), { recursive: true });
        await composeMusic({ apiKey: apiKey!, prompt: moodPrompt(mood), lengthMs: LIBRARY_SEC * 1000, outFile: libFile, fetch: deps.fetch });
        await store.addCost(id, (LIBRARY_SEC / 60) * MUSIC_USD_PER_MIN);
      }
      await copyFile(libFile, outFile);
    } else {
      const lengthMs = Math.min(600_000, Math.ceil(sec * 1000) + 1000);
      await composeMusic({ apiKey: apiKey!, prompt: musicPrompt(t), lengthMs, outFile, fetch: deps.fetch });
      await store.addCost(id, (lengthMs / 60_000) * MUSIC_USD_PER_MIN);
    }
    const name = `${AUTO_MUSIC_NAME}(${MUSIC_MOODS[mood].label})`;
    await store.updateProject(id, { music: { file: AUTO_MUSIC_FILE, name }, musicError: undefined });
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

/** 채널 오프닝 음악: 훅 동안 낮게 긴장을 쌓다가 큰 한 방(필름 띠와 맞춤) 뒤 잦아든다. 설정 폴더에 한 번 만들어 재사용 */
export const INTRO_FILE = 'channel-intro.mp3';
export const INTRO_MS = 9_000;
export const INTRO_PROMPT = [
  'Instrumental cold-open music for the first seconds of a Korean drama scene recap short (9 seconds).',
  'For the first 6 seconds: a low, suspenseful cinematic pulse with soft strings and a ticking texture that stays quiet under spoken dialogue.',
  'At 6 seconds: a quick rising swell that lands on one bold cinematic hit, then rings out and fades by 9 seconds.',
  'No vocals, no speech, no melody that competes with dialogue.',
].join('\n');

/** 음악에서 가장 큰 한 방이 시작되는 때(초): 순간 라우드니스(400ms 창)가 가장 큰 창의 시작 무렵 */
export async function measureHit(file: string): Promise<number> {
  const { stderr } = await execa('ffmpeg', ['-v', 'info', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-']);
  let best: [number, number] | undefined;
  for (const line of stderr.split('\n')) {
    const m = /t:\s*([\d.]+).*?M:\s*(-?[\d.]+)/.exec(line);
    if (m && (!best || Number(m[2]) > best[1])) best = [Number(m[1]), Number(m[2])];
  }
  return best ? Math.max(0, Math.round((best[0] - 0.35) * 100) / 100) : 0;
}

/** 오프닝이 켜진 프로젝트에 채널 오프닝 음악을 넣는다(없으면 ElevenLabs로 한 번 만든다). 실패하면 없이 계속한다. */
export async function addIntroMusic(id: string, deps: { fetch?: typeof fetch; settingsDir?: string } = {}): Promise<void> {
  const t = await store.loadTimeline(id);
  if (!t?.branding?.intro || t.branding.introStyle === 'badge' || t.branding.introMusic) return;
  const home = deps.settingsDir ?? loadConfig().home;
  const shared = join(home, INTRO_FILE);
  try {
    if (!existsSync(shared)) {
      const apiKey = loadConfig().elevenlabsKey;
      if (!apiKey) return;
      await mkdir(home, { recursive: true });
      await composeMusic({ apiKey, prompt: INTRO_PROMPT, lengthMs: INTRO_MS, outFile: shared, fetch: deps.fetch });
      await store.addCost(id, (INTRO_MS / 60_000) * MUSIC_USD_PER_MIN);
    }
    const hitSec = await measureHit(shared).catch(() => 0);
    await copyFile(shared, join(store.projectDir(id), INTRO_FILE));
    await store.saveTimeline(id, { ...t, branding: { ...t.branding, introMusic: { file: INTRO_FILE, hitSec } } });
  } catch (e) {
    await store.updateProject(id, { musicError: `오프닝 음악: ${(e as Error).message}` });
  }
}
