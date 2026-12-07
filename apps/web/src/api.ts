import type { GuardrailRule, Timeline, Utterance, FormatId, WorkInfo } from '@cutlab/core';

export type ProjectStatus =
  | 'uploaded' | 'preprocessing' | 'transcribing' | 'analyzing' | 'voicing' | 'draft' | 'rendering' | 'done' | 'error';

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
  targetSec?: number;
};

export type Metadata = { title: string; description: string; hashtags: string[] };

export type Detail = {
  project: Project;
  timeline: Timeline | null;
  utterances?: Utterance[];
  recentFormats?: FormatId[];
  metadata?: Metadata | null;
};

export const BUSY: ProjectStatus[] = ['uploaded', 'preprocessing', 'transcribing', 'analyzing', 'voicing', 'rendering'];

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  uploaded: '업로드됨',
  preprocessing: '전처리 중',
  transcribing: '대사 인식 중',
  analyzing: '장면 분석 중',
  voicing: '음성 생성 중',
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
  list: () => call<Project[]>('/api/projects'),
  get: (id: string) => call<Detail>(`/api/projects/${id}`),
  create: (form: FormData) => call<Project>('/api/projects', { method: 'POST', body: form }),
  saveTimeline: (id: string, t: Timeline) => call<Detail>(`/api/projects/${id}/timeline`, json('PUT', t)),
  confirm: (id: string) => call<Detail>(`/api/projects/${id}/confirm`, json('POST')),
  override: (id: string, rule: GuardrailRule) => call<Detail>(`/api/projects/${id}/override`, json('POST', { rule })),
  render: (id: string) => call<{ ok: true }>(`/api/projects/${id}/render`, json('POST')),
  retry: (id: string) => call<{ ok: true }>(`/api/projects/${id}/retry`, json('POST')),
  regenerate: (id: string, targetSec: number) => call<{ ok: true }>(`/api/projects/${id}/regenerate`, json('POST', { targetSec })),
};

export const fileUrl = (id: string, path: string) => `/api/projects/${id}/files/${path}`;
