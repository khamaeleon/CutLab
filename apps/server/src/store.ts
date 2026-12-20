import { copyFile, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { DEFAULT_STYLE, parseTimeline, type FormatId, type Style, type StyleRecipe, type TargetSec, type Timeline, type VideoCategory, type WorkInfo } from '@cutlab/core';
import type { Attribution } from './library';
import { loadConfig } from './config';
import { writeJsonAtomic } from './util/fs';

export type ProjectStatus =
  | 'uploaded' | 'preprocessing' | 'transcribing' | 'suggesting' | 'setup' | 'analyzing' | 'voicing' | 'composing' | 'draft' | 'rendering' | 'done' | 'error';

/** 참고로 고른 유튜브 숏츠(영상은 받지 않고 정보만) */
export type Reference = {
  videoId: string; title: string; channel: string; description: string; views: number; durationSec: number; url: string; thumb?: string;
  /** 참고 정보(검색 결과에만 채움): 좋아요·댓글 수, 올린 날, 채널 구독자 수(비공개면 없음) */
  likes?: number; comments?: number; publishedAt?: string; channelId?: string; subscribers?: number;
};

export type Project = {
  id: string;
  createdAt: string;
  prompt: string;
  work: WorkInfo;
  sourceFile: string;
  status: ProjectStatus;
  error?: string;
  costUsd: number;
  format?: FormatId;
  titles?: [string, string];
  formatReason?: string;
  renderProgress?: number;
  /** 렌더 대기 순서(1부터). 대기열에서 기다리는 동안만 있다 */
  renderQueue?: number;
  /** 목표 길이(초) */
  targetSec?: TargetSec;
  editingPreset?: 'reference-story';
  /** 단계별 만들기 2: 따라 할 참고 숏츠 스타일 레시피 */
  recipe?: StyleRecipe;
  /** 바로 만들기 배경음악(프로젝트 폴더 기준 파일) */
  music?: { file: string; name: string };
  /** 채널 오프닝·엔딩 카드(바로 만들기를 누를 때의 채널 설정, 로고는 프로젝트 폴더로 복사) → 타임라인 branding */
  branding?: { name: string; handle?: string; tagline?: string; logo?: string; intro: boolean; endCard: boolean };
  /** TMDB에서 고른 작품 로고(프로젝트 폴더 기준 PNG). 타임라인 workLogo로 옮긴다 */
  workLogo?: { file: string; aspect: number };
  /** TMDB에서 고른 작품 포스터(명대사 소개 화면). 타임라인 workPoster로 옮긴다 */
  workPoster?: { file: string; aspect: number; year?: string };
  /** 바로 만들기에서 음악을 올리지 않아 ElevenLabs로 자동 배경음악을 만든다 */
  autoMusic?: boolean;
  /** 자동 배경음악을 만들지 못한 사유(영상은 음악 없이 만든다) */
  musicError?: string;
  /** 바로 만들기에서 쓴 저장된 편집표 id(같은 원본이면 AI 대신 사용) */
  quickPlan?: string;
  /** 바로 만들기 영상 종류(없으면 줄거리 요약) */
  category?: VideoCategory;
  /** 라이브러리에서 고른 구간들(이어붙여 source.mp4를 만든다) */
  clips?: Array<{ libraryId: string; start: number; end: number }>;
  style?: Style;
  /** 설명란 출처 표기 */
  sources?: Attribution[];
  /** 참고 숏츠 */
  reference?: Reference;
  /** 자동 입력(추천) 실패 사유 */
  suggestError?: string;
  /** 번역판이면 원본 프로젝트와 언어 */
  translatedFrom?: { id: string; lang: string };
  /** YouTube 업로드 기록 */
  upload?: { videoId: string; url: string; privacy: 'public' | 'private' | 'scheduled'; publishAt?: string; at: string; thumbnailError?: string };
};

type CreateInput = {
  prompt: string;
  work: WorkInfo;
  targetSec?: TargetSec;
  style?: Style;
  sources?: Attribution[];
  editingPreset?: 'reference-story';
  /** 배경음악 원본 파일(프로젝트 폴더로 복사한다) */
  musicFile?: { path: string; name: string };
  autoMusic?: boolean;
  quickPlan?: string;
  category?: VideoCategory;
  recipe?: StyleRecipe;
} & ({ file: string; clips?: undefined } | { clips: NonNullable<Project['clips']>; file?: undefined });

const projectsRoot = () => join(loadConfig().home, 'projects');
export const projectDir = (id: string) => {
  if (!/^[\w가-힣.-]+$/.test(id)) throw new Error('잘못된 프로젝트 id');
  return join(projectsRoot(), id);
};

const pad = (n: number) => String(n).padStart(2, '0');
const slug = (s: string) => s.replace(/[^\w가-힣]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'clip';

export async function createProject(input: CreateInput): Promise<Project> {
  const d = new Date();
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const id = `${stamp}-${slug(input.work.title)}-${randomBytes(2).toString('hex')}`;
  const dir = projectDir(id);
  await mkdir(dir, { recursive: true });
  let sourceFile = 'source.mp4';
  if (input.file) {
    sourceFile = `source${extname(input.file).toLowerCase() || '.mp4'}`;
    await copyFile(input.file, join(dir, sourceFile));
  }
  const p: Project = {
    id, createdAt: d.toISOString(), prompt: input.prompt, work: input.work, sourceFile, status: 'uploaded', costUsd: 0,
    targetSec: input.targetSec ?? 60,
    style: input.style ?? DEFAULT_STYLE,
    ...(input.editingPreset && { editingPreset: input.editingPreset }),
    ...(input.quickPlan && { quickPlan: input.quickPlan }),
    ...(input.category && input.category !== 'recap' && { category: input.category }),
    ...(input.autoMusic && !input.musicFile && { autoMusic: true }),
    ...(input.recipe && { recipe: input.recipe }),
    ...(input.clips && { clips: input.clips }),
    ...(input.sources?.length && { sources: input.sources }),
  };
  if (input.musicFile) {
    const file = `music${extname(input.musicFile.path).toLowerCase() || '.mp3'}`;
    await copyFile(input.musicFile.path, join(dir, file));
    p.music = { file, name: input.musicFile.name };
  }
  await writeJsonAtomic(join(dir, 'project.json'), p);
  return p;
}

export async function getProject(id: string): Promise<Project> {
  return JSON.parse(await readFile(join(projectDir(id), 'project.json'), 'utf8'));
}

// 같은 프로젝트에 대한 동시 갱신을 순서대로 처리한다.
const locks = new Map<string, Promise<unknown>>();
export function updateProject(id: string, patch: Partial<Project>): Promise<Project> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.then(async () => {
    const p = { ...(await getProject(id)), ...patch };
    await writeJsonAtomic(join(projectDir(id), 'project.json'), p);
    return p;
  });
  locks.set(id, next.catch(() => undefined));
  return next;
}

export async function addCost(id: string, usd: number): Promise<void> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.then(async () => {
    const p = await getProject(id);
    p.costUsd = Math.round((p.costUsd + usd) * 1e6) / 1e6;
    await writeJsonAtomic(join(projectDir(id), 'project.json'), p);
  });
  locks.set(id, next.catch(() => undefined));
  await next;
}

export async function listProjects(): Promise<Project[]> {
  const root = projectsRoot();
  if (!existsSync(root)) return [];
  const ids = await readdir(root);
  const all = await Promise.all(
    ids.filter((id) => existsSync(join(root, id, 'project.json'))).map((id) => getProject(id)),
  );
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveJson(id: string, name: string, data: unknown): Promise<void> {
  await writeJsonAtomic(join(projectDir(id), name), data);
}
export async function loadJson<T = unknown>(id: string, name: string): Promise<T | null> {
  const f = join(projectDir(id), name);
  return existsSync(f) ? (JSON.parse(await readFile(f, 'utf8')) as T) : null;
}

export async function saveTimeline(id: string, t: Timeline): Promise<void> {
  await saveJson(id, 'timeline.json', parseTimeline(t));
  await updateProject(id, { format: t.format, titles: t.title });
}
export async function loadTimeline(id: string): Promise<Timeline | null> {
  const raw = await loadJson(id, 'timeline.json');
  return raw ? parseTimeline(raw) : null;
}

export async function recentFormats(n = 5, excludeId?: string): Promise<FormatId[]> {
  return (await listProjects()).filter((p) => p.format && p.id !== excludeId).slice(0, n).map((p) => p.format!);
}
export async function recentTitles(n = 5, excludeId?: string): Promise<string[]> {
  return (await listProjects())
    .filter((p) => p.titles && p.id !== excludeId)
    .slice(0, n)
    .map((p) => p.titles!.join(' / '));
}

export const BUSY_STATUSES: ProjectStatus[] = ['uploaded', 'preprocessing', 'transcribing', 'suggesting', 'analyzing', 'voicing', 'composing', 'rendering'];

/** 서버가 작업 중에 꺼졌던 프로젝트를 오류로 바꿔 다시 시도할 수 있게 한다(서버 시작 시 호출). */
export async function recoverInterrupted(): Promise<void> {
  for (const p of await listProjects()) {
    if (BUSY_STATUSES.includes(p.status)) {
      await updateProject(p.id, { status: 'error', error: '작업이 중단됐어요. 다시 시도해 주세요', renderQueue: undefined });
    }
  }
}

export async function removeFile(id: string, name: string): Promise<void> {
  await rm(join(projectDir(id), name), { force: true });
}
