// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Timeline } from '@cutlab/core';

// jsdom에서는 영상 플레이어를 실제로 돌릴 수 없어 자리표시자로 대체한다.
vi.mock('@remotion/player', () => ({ Player: () => <div data-testid="player" /> }));

import { Editor } from '../src/pages/Editor';
import { Upload } from '../src/pages/Upload';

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

describe('Editor', () => {
  it('shows narration coverage below 60% as bad', async () => {
    responses.push(() => detail(timeline()));
    render(<Editor id="p1" />);
    const gauge = await screen.findByTestId('coverage');
    expect(gauge.textContent).toContain('58%');
    expect(gauge.getAttribute('data-state')).toBe('bad');
  });

  it('offers to override blocking issues', async () => {
    responses.push(() => detail(timeline()));
    render(<Editor id="p1" />);
    expect((await screen.findAllByRole('button', { name: '무시하고 진행' })).length).toBeGreaterThan(0);
  });

  it('enables rendering after overriding the coverage block and confirming', async () => {
    responses.push(() => detail(timeline()));
    responses.push(() => detail(timeline({ overrides: ['narration-coverage'] })));
    responses.push(() => detail(timeline({ overrides: ['narration-coverage'], confirmed: true })));
    render(<Editor id="p1" />);
    const renderBtn = await screen.findByRole('button', { name: '렌더링' });
    expect((renderBtn as HTMLButtonElement).disabled).toBe(true);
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
    responses.push(() => detail(timeline()));
    render(<Editor id="p1" />);
    await screen.findByRole('button', { name: '무시하고 진행' });
    fireEvent.change(screen.getAllByLabelText('내레이션')[0], { target: { value: '고친 문장' } });
    expect((screen.getByRole('button', { name: '무시하고 진행' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Length choice', () => {
  it('sends the chosen length on upload', async () => {
    responses.push((_url, init) => {
      expect((init!.body as FormData).get('targetSec')).toBe('180');
      return { id: 'new' };
    });
    const created: string[] = [];
    render(<Upload onCreated={(id) => created.push(id)} />);
    fireEvent.change(screen.getByLabelText('작품명 *'), { target: { value: '작품' } });
    fireEvent.change(screen.getByLabelText('프롬프트 (선택)'), { target: { value: '해설' } });
    fireEvent.click(screen.getByRole('radio', { name: '3분' }));
    fireEvent.change(screen.getByLabelText('클립 파일'), { target: { files: [new File(['x'], 'a.mp4', { type: 'video/mp4' })] } });
    fireEvent.click(screen.getByRole('button', { name: '초안 만들기' }));
    await waitFor(() => expect(created).toEqual(['new']));
  });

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

describe('Upload', () => {
  it('sends without a prompt', async () => {
    responses.push((_url, init) => {
      expect((init!.body as FormData).get('prompt')).toBe('');
      return { id: 'new' };
    });
    const created: string[] = [];
    render(<Upload onCreated={(id) => created.push(id)} />);
    fireEvent.change(screen.getByLabelText('작품명 *'), { target: { value: '작품' } });
    fireEvent.change(screen.getByLabelText('클립 파일'), { target: { files: [new File(['x'], 'a.mp4', { type: 'video/mp4' })] } });
    fireEvent.click(screen.getByRole('button', { name: '초안 만들기' }));
    await waitFor(() => expect(created).toEqual(['new']));
  });

  it('requires a work title before sending', async () => {
    render(<Upload onCreated={() => undefined} />);
    fireEvent.change(screen.getByLabelText('프롬프트 (선택)'), { target: { value: '해설' } });
    fireEvent.click(screen.getByRole('button', { name: '초안 만들기' }));
    expect(await screen.findByText('작품명을 입력해 주세요')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
