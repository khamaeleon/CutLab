// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Timeline } from '@cutlab/core';

// jsdom에서는 영상 플레이어를 실제로 돌릴 수 없어 자리표시자로 대체한다.
vi.mock('@remotion/player', () => ({ Player: () => <div data-testid="player" /> }));

import { Editor } from '../src/pages/Editor';

const timeline = (extra: Partial<Timeline> = {}): Timeline => ({
  version: 2,
  format: 'story-recap',
  title: ['첫 줄', '둘째 [줄]'],
  workTitle: '테스트 작품',
  source: { width: 1920, height: 770, duration: 200, crop: [0, 154, 1920, 770] },
  segments: [
    { id: 's1', type: 'narrate', src: [0, 58], narration: '긴 내레이션', caption: 'auto', audio: { file: 'audio/s1.mp3', durationMs: 58000, textHash: 'h' } },
    { id: 's2', type: 'dialogue', src: [58, 62] },
    { id: 's3', type: 'narrate', src: [62, 100], narration: '짧은 음성 문장', caption: 'auto', audio: { file: 'audio/s3.mp3', durationMs: 0, textHash: 'h' } },
  ],
  confirmed: false,
  overrides: [],
  ...extra,
});

/** 원본 대사가 6초 이어지는 타임라인: 무시할 수 있는 차단(raw-audio-run)이 생긴다.
 *  내레이션 60% 미만은 이제 경고(warn)라 무시 버튼이 없다(core guardrails 참고). */
const rawRun = (extra: Partial<Timeline> = {}): Timeline =>
  timeline({
    segments: [
      { id: 's1', type: 'narrate', src: [0, 58], narration: '긴 내레이션', caption: 'auto', audio: { file: 'audio/s1.mp3', durationMs: 58000, textHash: 'h' } },
      { id: 's2', type: 'dialogue', src: [58, 64] },
      { id: 's3', type: 'narrate', src: [64, 100], narration: '짧은 음성 문장', caption: 'auto', audio: { file: 'audio/s3.mp3', durationMs: 0, textHash: 'h' } },
    ],
    ...extra,
  });

const detail = (t: Timeline, status = 'draft') => ({
  project: { id: 'p1', status, error: status === 'error' ? '음성 생성 실패: s3' : undefined, costUsd: 0.02, work: { title: '테스트 작품' }, prompt: 'x', createdAt: '', sourceFile: 'source.mp4' },
  timeline: t,
  utterances: [],
  metadata: { title: '제목', description: '설명', hashtags: ['a'] },
});

let responses: Array<(url: string, init?: RequestInit) => unknown> = [];
beforeEach(() => {
  responses = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const next = responses.shift();
    const body = next ? next(url, init) : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** 편집기는 도구 탭 방식이라, 원하는 패널의 탭을 먼저 연다(최종 검수는 상단 툴바 버튼). */
async function openTool(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
}

describe('Editor', () => {
  it('shows narration coverage below 60% as bad', async () => {
    responses.push(() => detail(timeline()));
    render(<Editor id="p1" />);
    await openTool('최종 검수');
    const gauge = await screen.findByTestId('coverage');
    expect(gauge.textContent).toContain('58%');
    expect(gauge.getAttribute('data-state')).toBe('bad');
  });

  it('offers to override blocking issues', async () => {
    responses.push(() => detail(rawRun()));
    render(<Editor id="p1" />);
    await openTool('최종 검수');
    expect((await screen.findAllByRole('button', { name: '무시하고 진행' })).length).toBeGreaterThan(0);
  });

  it('enables rendering after overriding a blocking rule and confirming', async () => {
    responses.push(() => detail(rawRun()));
    responses.push(() => detail(rawRun({ overrides: ['raw-audio-run'] })));
    responses.push(() => detail(rawRun({ overrides: ['raw-audio-run'], confirmed: true })));
    render(<Editor id="p1" />);
    const renderBtn = await screen.findByRole('button', { name: '렌더링' });
    expect((renderBtn as HTMLButtonElement).disabled).toBe(true);
    await openTool('최종 검수');
    fireEvent.click(await screen.findByRole('button', { name: '무시하고 진행' }));
    await waitFor(() => expect(screen.queryAllByRole('button', { name: '무시하고 진행' })).toHaveLength(0));
    expect((screen.getByRole('button', { name: '렌더링' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '확정' }));
    await waitFor(() => expect((screen.getByRole('button', { name: '렌더링' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('locks rendering again when narration is edited', async () => {
    responses.push(() => detail(timeline({ overrides: ['narration-coverage'], confirmed: true })));
    render(<Editor id="p1" />);
    await waitFor(() => expect((screen.getByRole('button', { name: '렌더링' }) as HTMLButtonElement).disabled).toBe(false));
    await openTool('오디오');
    fireEvent.change(screen.getAllByLabelText('내레이션')[0], { target: { value: '고친 문장' } });
    expect((screen.getByRole('button', { name: '렌더링' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Editor recovery', () => {
  it('offers retry when the project is in error with a timeline', async () => {
    responses.push(() => detail(timeline(), 'error'));
    responses.push((url) => (expect(url).toBe('/api/projects/p1/retry'), { ok: true }));
    responses.push(() => detail(timeline()));
    render(<Editor id="p1" />);
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull());
  });

  it('disables override while there are unsaved edits', async () => {
    responses.push(() => detail(rawRun()));
    render(<Editor id="p1" />);
    await openTool('오디오');
    fireEvent.change(screen.getAllByLabelText('내레이션')[0], { target: { value: '고친 문장' } });
    await openTool('최종 검수');
    expect((screen.getByRole('button', { name: '무시하고 진행' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Length choice', () => {
  it('regenerates the draft at another length from the editor', async () => {
    responses.push(() => detail(timeline({ targetSec: 60 })));
    responses.push((url, init) => {
      expect(url).toBe('/api/projects/p1/regenerate');
      expect(JSON.parse(String(init!.body))).toEqual({ targetSec: 120 });
      return { ok: true };
    });
    responses.push(() => ({ ...detail(timeline()), timeline: null, project: { ...detail(timeline()).project, status: 'analyzing' } }));
    render(<Editor id="p1" />);
    fireEvent.change(await screen.findByLabelText('목표 길이'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: '이 길이로 다시 만들기' }));
    expect(await screen.findByText('장면 분석 중')).toBeTruthy();
  });
});

describe('Editor sources', () => {
  it('warns when a public domain source has no creator', async () => {
    responses.push(() => {
      const d = detail(timeline());
      return { ...d, project: { ...d.project, sources: [{ title: 'Old Film', license: 'Public Domain', sourceUrl: 'u', sourceName: 'Internet Archive' }] } };
    });
    render(<Editor id="p1" />);
    expect(await screen.findByText(/원작자\(감독·제작사\)가 비어 있어요/)).toBeTruthy();
  });
});

describe('Editor voice', () => {
  it('applies a new voice and emotion', async () => {
    responses.push(() => ({ ...detail(timeline()), voices: undefined }));
    responses.push(() => ({ voices: [{ id: 'onyx', label: 'Onyx' }, { id: 'coral', label: 'Coral' }], emotions: [{ id: 'auto', label: '자동' }, { id: 'warm', label: '따뜻' }], perspectives: [] }));
    responses.push((url, init) => {
      expect(url).toBe('/api/projects/p1/style');
      expect(JSON.parse(String(init!.body))).toEqual({ voice: 'coral', emotion: 'warm' });
      // 기본 목소리로 되돌릴 때는 voice: null을 보낸다
      return detail(timeline());
    });
    render(<Editor id="p1" />);
    await openTool('오디오');
    fireEvent.click(await screen.findByRole('button', { name: '🎙️ 성우·감정 바꾸기' }));
    fireEvent.change(await screen.findByLabelText('성우'), { target: { value: 'coral' } });
    fireEvent.change(screen.getByLabelText('감정'), { target: { value: 'warm' } });
    fireEvent.click(screen.getByRole('button', { name: '성우 적용' }));
    await waitFor(() => expect(responses).toHaveLength(0));
  });
});
