import { uploadInChunks } from './upload';
import type { GuardrailRule, Timeline, Utterance, FormatId, WorkInfo, Style, Settings, Lang, StyleRecipe, VideoCategory } from '@cutlab/core';

export type ProjectStatus =
  | 'uploaded' | 'preprocessing' | 'transcribing' | 'suggesting' | 'setup' | 'analyzing' | 'voicing' | 'composing' | 'draft' | 'rendering' | 'done' | 'error';

export type Project = {
  id: string;
  createdAt: string;
  prompt: string;
  work: WorkInfo;
  status: ProjectStatus;
  error?: string;
  costUsd: number;
  format?: FormatId;
  titles?: [string, string];
  formatReason?: string;
  renderProgress?: number;
  /** 렌더 대기 순서(1부터). 대기 중일 때만 있다 */
  renderQueue?: number;
  targetSec?: number;
  editingPreset?: 'reference-story';
  style?: Style;
  clips?: Clip[];
  sources?: Attribution[];
  upload?: UploadRecord;
  reference?: Reference;
  suggestError?: string;
  /** 바로 만들기에서 ElevenLabs로 배경음악을 자동으로 만드는지 */
  autoMusic?: boolean;
  music?: { file: string; name: string };
  /** 자동 배경음악을 만들지 못한 사유 */
  musicError?: string;
  translatedFrom?: { id: string; lang: string };
};

export type Reference = {
  videoId: string; title: string; channel: string; description: string; views: number; durationSec: number; url: string; thumb?: string;
  likes?: number; comments?: number; publishedAt?: string; channelId?: string; subscribers?: number;
};
export type SearchOrder = 'relevance' | 'viewCount' | 'date';
export type Suggestion = {
  work: WorkInfo & { titleSource: 'pd' | 'file' | 'dialogue' | 'none' };
  recognized?: { title: string; year?: string; director?: string; cast?: string[] };
  prompt: string;
  targetSec: number;
  style: Style;
  range: { start: number; end: number };
  ranges?: Array<{ start: number; end: number }>;
  format: FormatId;
  layout: NonNullable<Style['layout']>;
};
export type AIProvider = 'chatgpt' | 'claude' | 'gemini';
export type AIProviderStatus = Record<AIProvider, boolean>;
export type WorkCheckResult = {
  query: string;
  count: number;
  topViews: number;
  medianViews: number;
  oldCount: number;
  oldest?: string;
  demand: 'high' | 'mid' | 'low' | 'unknown';
  longevity: 'good' | 'some' | 'none' | 'unknown';
  notes: string[];
  top: Array<{ videoId: string; title: string; channel: string; views: number; publishedAt: string; url: string }>;
};

export type TmdbSearchResult = {
  id: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year?: string;
  overview: string;
  posterUrl?: string;
};
export type TmdbWorkDetails = TmdbSearchResult & { director?: string; cast: string[] };
export type LocalFile = { name: string; path: string; folder: string; size: number; mtime: string; imported: boolean };
export type UploadRecord = { videoId: string; url: string; privacy: 'public' | 'private' | 'scheduled'; publishAt?: string; at: string; thumbnailError?: string };
export type QaIssue = { kind: string; severity: 'warn' | 'info'; at?: number; segment?: string; message: string };
export type QaReport = { at: string; issues: QaIssue[]; costUsd: number };
export type YtStatus = { configured: boolean; connected: boolean };
export type UploadBody = {
  privacy: 'public' | 'private' | 'scheduled';
  publishAt?: string;
  nextSlot?: boolean;
  title: string;
  description: string;
  tags: string[];
  synthetic: boolean;
};

export type Clip = { libraryId: string; start: number; end: number };

export type Attribution = { title: string; creator?: string; year?: string; license: string; licenseUrl?: string; sourceUrl: string; sourceName: string };

export type LibraryItem = {
  id: string;
  createdAt: string;
  kind: 'upload' | 'archive' | 'commons';
  title: string;
  file?: string;
  duration: number;
  width: number;
  height: number;
  status: 'downloading' | 'processing' | 'ready' | 'error';
  progress?: number;
  error?: string;
  attribution?: Attribution;
  origin?: { source: 'archive' | 'commons'; id: string };
  /** 내 폴더에서 가져온 원본 경로 */
  localPath?: string;
};

export type IdentifiedWork = { title: string | null; originalTitle: string | null; year: string | null; scene: string | null; query: string | null };

export type PdResult = { source: 'archive' | 'commons'; id: string; title: string; year?: string; creator?: string; license: string; thumb?: string; duration?: number; sourceUrl: string };

export type VoiceOptions = { voices: Array<{ id: string; label: string; previewUrl?: string }>; voiceNotice?: string; emotions: Array<{ id: string; label: string }>; perspectives: Array<{ id: string; label: string }> };

export type Metadata = { title: string; titleOptions?: string[]; description: string; hashtags: string[] };

export type Detail = {
  project: Project;
  timeline: Timeline | null;
  utterances?: Utterance[];
  recentFormats?: FormatId[];
  metadata?: Metadata | null;
  qa?: QaReport | null;
  suggestion?: Suggestion | null;
  channel?: { name: string };
  hasThumbnail?: boolean;
  /** CapCut용 자막 없는 영상(output-clean.mp4)과 subtitles.srt가 준비됐는지 */
  hasCapcut?: boolean;
};

export const BUSY: ProjectStatus[] = ['uploaded', 'preprocessing', 'transcribing', 'suggesting', 'analyzing', 'voicing', 'composing', 'rendering'];

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  uploaded: '업로드됨',
  preprocessing: '전처리 중',
  transcribing: '대사 인식 중',
  suggesting: 'AI 추천 중',
  setup: '설정 중',
  analyzing: '장면 분석 중',
  voicing: '음성 생성 중',
  composing: '배경음악 만드는 중',
  draft: '초안',
  rendering: '렌더링 중',
  done: '완료',
  error: '오류',
};

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { message?: string }).message ?? `요청 실패 (${res.status})`);
  return body as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: body === undefined ? undefined : { 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const api = {
  me: () => call<{ email: string; owner: boolean; shared: boolean }>('/api/me'),
  list: () => call<Project[]>('/api/projects'),
  get: (id: string) => call<Detail>(`/api/projects/${id}`),
  create: (body: { clips: Clip[]; work: WorkInfo; prompt: string; targetSec: number; style: Style }) => call<Project>('/api/projects', json('POST', body)),
  /** workTitle: 영상 최하단에 넣을 드라마·영화 제목(선택) */
  /** category: 영상 종류(없거나 recap이면 줄거리 요약) */
  quick: (libraryId: string, music?: File, recipe?: StyleRecipe, workTitle?: string, tmdb?: { mediaType: 'movie' | 'tv'; id: number }, category?: VideoCategory) => {
    const title = workTitle?.trim();
    const kind = category && category !== 'recap' ? category : undefined;
    if (!music) return call<Project>('/api/projects/quick', json('POST', { libraryId, ...(recipe && { recipe }), ...(title && { workTitle: title }), ...(tmdb && { tmdb }), ...(kind && { category: kind }) }));
    const form = new FormData();
    form.append('libraryId', libraryId);
    if (kind) form.append('category', kind);
    if (recipe) form.append('recipe', JSON.stringify(recipe));
    if (title) form.append('workTitle', title);
    if (tmdb) form.append('tmdb', JSON.stringify(tmdb));
    form.append('music', music);
    return call<Project>('/api/projects/quick', { method: 'POST', body: form });
  },
  /** 참고 숏츠 스타일 분석(영상은 받지 않고 서버가 Gemini에 링크만 넘긴다) */
  referenceStyle: (url: string, info?: { title?: string; channel?: string }) =>
    call<{ status: 'ready'; recipe: StyleRecipe } | { status: 'analyzing'; videoId: string }>('/api/reference/style', json('POST', { url, ...info })),
  referenceStyleStatus: (videoId: string) =>
    call<{ status: 'ready'; recipe: StyleRecipe } | { status: 'analyzing' } | { status: 'error'; error: string }>(`/api/reference/style/${encodeURIComponent(videoId)}`),
  library: () => call<LibraryItem[]>('/api/library'),
  /** 큰 파일도 올라가도록 조각으로 나눠 보낸다(진행률 0~1). */
  uploadToLibrary: (file: File, onProgress?: (ratio: number) => void, onStage?: (s: 'uploading' | 'processing') => void) =>
    uploadInChunks(file, onProgress, undefined, undefined, undefined, onStage),
  reimport: (id: string) => call<LibraryItem>(`/api/library/${id}/reimport`, json('POST')),
  deleteFromLibrary: (id: string) => call<{ ok: true }>(`/api/library/${id}`, json('DELETE')),
  pdSearch: (source: 'archive' | 'commons', q: string) =>
    call<{ englishQuery: string; results: PdResult[] }>(`/api/pd/search?source=${source}&q=${encodeURIComponent(q)}`),
  pdImport: (source: 'archive' | 'commons', id: string) => call<LibraryItem>('/api/pd/import', json('POST', { source, id })),
  voices: () => call<VoiceOptions>('/api/voices'),
  updateStyle: (id: string, style: Partial<Style>) => call<Detail>(`/api/projects/${id}/style`, json('PUT', style)),
  saveTimeline: (id: string, t: Timeline) => call<Detail>(`/api/projects/${id}/timeline`, json('PUT', t)),
  confirm: (id: string) => call<Detail>(`/api/projects/${id}/confirm`, json('POST')),
  override: (id: string, rule: GuardrailRule) => call<Detail>(`/api/projects/${id}/override`, json('POST', { rule })),
  render: (id: string) => call<{ ok: true }>(`/api/projects/${id}/render`, json('POST')),
  exportCapcut: (id: string) => call<{ ok: true }>(`/api/projects/${id}/export-capcut`, json('POST')),
  metadata: (id: string) => call<Metadata>(`/api/projects/${id}/metadata`, json('POST')),
  capcutDraft: (id: string) => call<{ name: string; folder: string; duration: number; notes?: string[] }>(`/api/projects/${id}/capcut-draft`, json('POST')),
  retry: (id: string) => call<{ ok: true }>(`/api/projects/${id}/retry`, json('POST')),
  regenerate: (id: string, targetSec: number) => call<{ ok: true }>(`/api/projects/${id}/regenerate`, json('POST', { targetSec })),
  prepare: (body: { clips: Clip[]; reference?: Reference }) => call<Project>('/api/projects/prepare', json('POST', body)),
  detectSpeechClips: (clips: Clip[]) => call<{ clips: Clip[] }>('/api/speech/detect', json('POST', { clips })),
  aiProviders: () => call<AIProviderStatus>('/api/ai/providers'),
  workCheck: (title: string) => call<WorkCheckResult>(`/api/work-check?title=${encodeURIComponent(title)}`),
  tmdbStatus: () => call<{ configured: boolean }>('/api/tmdb/status'),
  tmdbSearch: (query: string) => call<{ results: TmdbSearchResult[] }>(`/api/tmdb/search?q=${encodeURIComponent(query)}`),
  tmdbLogo: (mediaType: TmdbSearchResult['mediaType'], id: number) =>
    call<{ logo?: { url: string; aspect: number } }>(`/api/tmdb/${mediaType}/${id}/logo`),
  tmdbDetails: (mediaType: TmdbSearchResult['mediaType'], id: number) =>
    call<TmdbWorkDetails>(`/api/tmdb/${mediaType}/${id}`),
  suggest: (id: string, provider: AIProvider) => call<Suggestion>(`/api/projects/${id}/suggest`, json('POST', { provider })),
  start: (id: string, body: { work: WorkInfo; prompt: string; targetSec: number; style: Style }) => call<{ ok: true }>(`/api/projects/${id}/start`, json('POST', body)),
  ytSearch: (q: string, order: SearchOrder = 'relevance') => call<{ results: Reference[] }>(`/api/youtube/search?q=${encodeURIComponent(q)}${order === 'relevance' ? '' : `&order=${order}`}`),
  localFiles: () => call<{ files: LocalFile[]; missing: string[] }>('/api/folders/files'),
  importLocal: (path: string) => call<LibraryItem>('/api/library/local', json('POST', { path })),
  settings: () => call<Settings>('/api/settings'),
  saveSettings: (s: Partial<Settings>) => call<Settings>('/api/settings', json('PUT', s)),
  /** 채널 주소로 이름·핸들·소개·프로필을 가져와 오프닝·엔딩 카드를 켠다 */
  importChannel: (url: string) => call<Settings>('/api/settings/channel', json('POST', { url })),
  identifyReference: (r: Reference) =>
    call<{ work: IdentifiedWork; results: PdResult[] }>('/api/reference/identify', json('POST', { title: r.title, channel: r.channel, description: r.description })),
  ytStatus: () => call<YtStatus>('/api/youtube/status'),
  nextSlot: () => call<{ at: string | null }>('/api/youtube/next-slot'),
  ytDisconnect: () => call<{ ok: true }>('/api/youtube/disconnect', json('POST')),
  thumbnail: (id: string, body: { frameTime?: number; text?: [string, string]; ai?: boolean }) =>
    call<{ file: string; cost: number; warning?: string }>(`/api/projects/${id}/thumbnail`, json('POST', body)),
  qa: (id: string) => call<QaReport>(`/api/projects/${id}/qa`, json('POST')),
  upload: (id: string, body: UploadBody) => call<UploadRecord>(`/api/projects/${id}/upload`, json('POST', body)),
  translate: (id: string, lang: Lang) => call<{ id: string }>(`/api/projects/${id}/translate`, json('POST', { lang })),
};

export const YT_CONNECT_URL = '/api/youtube/connect';
export const sfxUrl = (name: string) => `/api/sfx/${name}.wav`;

export const fileUrl = (id: string, path: string) => `/api/projects/${id}/files/${path}`;

export const libraryFileUrl = (id: string, path: string) => `/api/library/${id}/files/${path}`;
export const filmstripUrl = (id: string) => `/api/library/${id}/filmstrip`;
export const voiceSampleUrl = (voice: string, emotion: string) => `/api/voices/${voice}/sample?emotion=${emotion}`;
/** 0:00 형식(구간 표시용) */
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export const mmss = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m}분${s ? ` ${s}초` : ''}` : `${s}초`;
};
