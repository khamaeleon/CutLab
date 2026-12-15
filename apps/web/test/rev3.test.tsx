// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Timeline } from '@cutlab/core';

vi.mock('@remotion/player', () => ({ Player: () => <div data-testid="player" /> }));

import { Editor } from '../src/pages/Editor';
import { Settings } from '../src/pages/Settings';

const timeline = (extra: Partial<Timeline> = {}): Timeline => ({
  version: 2, format: 'story-recap', title: ['첫 줄', '둘째 [줄]'], workTitle: '테스트 작품',
  source: { width: 1920, height: 770, duration: 200, crop: [0, 154, 1920, 770] },
  segments: [
    { id: 's1', type: 'narrate', src: [0, 50], narration: '긴 내레이션', caption: 'auto', audio: { file: 'audio/s1.mp3', durationMs: 50000, textHash: 'h' }, sfx: [{ name: 'whoosh', at: 1 }] },
    { id: 's2', type: 'dialogue', src: [50, 54] },
  ],
  commentCard: { text: '여러분이라면?', at: 10, dur: 3 },
  thumbnail: { frameTime: 20, text: ['썸네일', '[둘째]'] },
  confirmed: true, overrides: [],
  ...extra,
});
const detail = (o: { status?: string; qa?: unknown; sources?: unknown; upload?: unknown } = {}) => ({
  project: { id: 'p1', status: o.status ?? 'draft', costUsd: 0.02, work: { title: '테스트 작품' }, prompt: 'x', createdAt: '', sources: o.sources, upload: o.upload },
  timeline: timeline(),
  utterances: [],
  metadata: { title: '업로드 제목', description: '설명', hashtags: ['쇼츠'] },
  qa: o.qa ?? null,
  channel: { name: '명장면 해부' },
  hasThumbnail: false,
});

let responses: Array<(url: string, init?: RequestInit) => unknown> = [];
let calls: Array<{ url: string; init?: RequestInit }> = [];
beforeEach(() => {
  responses = [];
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    const body = next ? next(url, init) : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  location.hash = '';
});

/** 편집기는 도구 탭 방식이라, 원하는 패널의 탭을 먼저 연다. */
async function openTool(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
}

describe('Editor rev3 panels', () => {
  it('shows QA findings after rendering', async () => {
    responses.push(() => detail({ status: 'done', qa: { at: '', costUsd: 0, measure: {}, issues: [{ kind: 'visual', severity: 'warn', at: 4, message: '자막이 얼굴을 가려요' }] } }));
    render(<Editor id="p1" />);
    await openTool('최종 검수');
    expect(await screen.findByText(/자막이 얼굴을 가려요/)).toBeTruthy();
  });

  it('edits the comment card and lists sound effects', async () => {
    responses.push(() => detail());
    render(<Editor id="p1" />);
    await openTool('효과');
    const card = (await screen.findByLabelText('댓글 카드 문구')) as HTMLInputElement;
    expect(card.value).toBe('여러분이라면?');
    expect(screen.getByText(/휙/)).toBeTruthy();
    fireEvent.change(card, { target: { value: '여러분 생각은?' } });
    expect((screen.getByRole('button', { name: '변경 저장' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('moves the title in the editor and marks the script changed', async () => {
    responses.push(() => detail());
    render(<Editor id="p1" />);
    await openTool('텍스트');
    fireEvent.click(await screen.findByRole('tab', { name: '위치' }));
    const slider = await screen.findByRole('slider', { name: '상단 제목 위치' });
    expect(slider.getAttribute('aria-valuenow')).toBe('110');
    fireEvent.keyDown(slider, { key: 'ArrowDown', shiftKey: true });
    expect(slider.getAttribute('aria-valuenow')).toBe('160');
    expect((screen.getByRole('button', { name: '변경 저장' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole('slider', { name: '하단 제목 위치' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: '색상·글꼴' }));
    fireEvent.click(screen.getByRole('radio', { name: '배경색 흰색' }));
    expect((screen.getByRole('radio', { name: '배경색 흰색' }) as HTMLInputElement).checked).toBe(true);
  });

  it('sets a focus for one segment that overrides the whole-video focus', async () => {
    responses.push(() => detail());
    render(<Editor id="p1" />);
    await openTool('미디어');
    fireEvent.change(await screen.findByLabelText('포커스 구간'), { target: { value: 's2' } });
    const f = screen.getByRole('slider', { name: '구간 포커스' });
    fireEvent.keyDown(f, { key: 'ArrowRight' });
    expect(f.getAttribute('aria-valuetext')).toContain('가로 55%');
    fireEvent.click(screen.getByRole('button', { name: '전체 포커스 따르기' }));
    expect(screen.getByRole('slider', { name: '구간 포커스' }).getAttribute('aria-valuetext')).toContain('가로 50%');
    expect((screen.getByRole('button', { name: '변경 저장' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('uploads to YouTube in the next free slot', async () => {
    responses.push(() => detail({ status: 'done' }));
    responses.push(() => ({ configured: true, connected: true }));
    responses.push(() => ({ at: '2026-12-12T10:00:00.000Z' }));
    responses.push(() => ({ videoId: 'v1', url: 'https://youtube.com/shorts/v1', privacy: 'scheduled', publishAt: '2026-12-12T10:00:00.000Z', at: '' }));
    responses.push(() => detail({ status: 'done', upload: { videoId: 'v1', url: 'https://youtube.com/shorts/v1', privacy: 'scheduled', publishAt: '2026-12-12T10:00:00.000Z', at: '' } }));
    render(<Editor id="p1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'YouTube에 올리기' }));
    fireEvent.click(await screen.findByLabelText('예약 공개'));
    expect(await screen.findByText(/12월 12일/)).toBeTruthy();
    expect(((await screen.findByLabelText('유튜브 제목')) as HTMLInputElement).value).toBe('업로드 제목');
    fireEvent.click(screen.getByRole('button', { name: '올리기' }));
    await screen.findByText(/youtube.com\/shorts\/v1/);
    const up = calls.find((c) => c.url.endsWith('/upload'))!;
    expect(JSON.parse(String(up.init!.body))).toMatchObject({ privacy: 'scheduled', nextSlot: true, title: '업로드 제목', tags: ['쇼츠'], synthetic: false });
  });

  it('shows QA warnings next to the upload button', async () => {
    responses.push(() => detail({ status: 'done', qa: { at: '', costUsd: 0, measure: {}, issues: [{ kind: 'black', severity: 'warn', message: 'a' }, { kind: 'visual', severity: 'warn', message: 'b' }, { kind: 'ai-error', severity: 'info', message: 'c' }] } }));
    render(<Editor id="p1" />);
    expect(await screen.findByText('검수 경고 2개')).toBeTruthy();
  });

  it('defaults Wikimedia sources to private', async () => {
    responses.push(() => detail({ status: 'done', sources: [{ title: 'x', license: 'CC BY', sourceUrl: 'u', sourceName: 'Wikimedia Commons' }] }));
    responses.push(() => ({ configured: true, connected: true }));
    render(<Editor id="p1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'YouTube에 올리기' }));
    expect(((await screen.findByLabelText('비공개')) as HTMLInputElement).checked).toBe(true);
  });

  it('makes a translated version and opens it', async () => {
    responses.push(() => detail({ status: 'done' }));
    responses.push(() => ({ id: 'p2' }));
    render(<Editor id="p1" />);
    fireEvent.change(await screen.findByLabelText('번역 언어'), { target: { value: 'en' } });
    fireEvent.click(screen.getByRole('button', { name: '번역판 만들기' }));
    await waitFor(() => expect(location.hash).toBe('#/p/p2'));
    expect(JSON.parse(String(calls[1].init!.body))).toEqual({ lang: 'en' });
  });
});

describe('Settings', () => {
  it('saves the channel name and upload times', async () => {
    responses.push(() => ({ channelName: '내 채널', uploadSlots: ['08:00', '19:00'], extras: { commentCard: true, sfx: true, fx: true } }));
    responses.push(() => ({ configured: false, connected: false }));
    responses.push((_u, init) => JSON.parse(String(init!.body)));
    render(<Settings />);
    fireEvent.change(await screen.findByLabelText('채널 이름'), { target: { value: '명장면 해부' } });
    fireEvent.click(screen.getByLabelText('효과음'));
    fireEvent.click(screen.getByRole('button', { name: '설정 저장' }));
    await screen.findByText('저장했어요');
    const put = calls.find((c) => c.init?.method === 'PUT')!;
    expect(JSON.parse(String(put.init!.body))).toMatchObject({ channelName: '명장면 해부', uploadSlots: ['08:00', '19:00'], extras: { sfx: false } });
    expect(screen.getByText(/YT_CLIENT_ID/)).toBeTruthy();
  });
});
