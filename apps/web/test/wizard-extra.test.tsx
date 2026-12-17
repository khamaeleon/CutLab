// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@remotion/player', () => ({ Player: () => <div data-testid="player" /> }));
import { Editor } from '../src/pages/Editor';
import { Settings } from '../src/pages/Settings';
import { resetMeForTests } from '../src/me';

let responses: Array<(url: string, init?: RequestInit) => unknown> = [];
let calls: Array<{ url: string; init?: RequestInit }> = [];
beforeEach(() => {
  responses = [];
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/me') return new Response(JSON.stringify({ email: 'o@x.com', owner: true, shared: false }), { status: 200 });
    calls.push({ url, init });
    const next = responses.shift();
    return new Response(JSON.stringify(next ? next(url, init) : {}), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetMeForTests();
});

describe('wizard extras', () => {
  it('offers to continue setting up a prepared project', async () => {
    responses.push(() => ({ project: { id: 'p1', status: 'setup', costUsd: 0, work: { title: '' }, prompt: '', createdAt: '' }, timeline: null }));
    render(<Editor id="p1" />);
    const link = await screen.findByRole('link', { name: '설정 이어서 하기' });
    expect(link.getAttribute('href')).toBe('#/new/p1');
  });

  it('edits the video folders in settings', async () => {
    responses.push(() => ({ channelName: '내 채널', uploadSlots: ['08:00'], extras: { commentCard: true, sfx: true, fx: true }, watchFolders: ['~/Movies'] }));
    responses.push(() => ({ configured: false, connected: false }));
    responses.push((_u, init) => JSON.parse(String(init!.body)));
    render(<Settings />);
    fireEvent.click(await screen.findByRole('button', { name: '+ 폴더 추가' }));
    fireEvent.change(screen.getByLabelText('영상 폴더 2'), { target: { value: '~/Movies/OBS' } });
    fireEvent.click(screen.getByRole('button', { name: '설정 저장' }));
    await screen.findByText('저장했어요');
    const put = calls.find((c) => c.init?.method === 'PUT')!;
    expect(JSON.parse(String(put.init!.body)).watchFolders).toEqual(['~/Movies', '~/Movies/OBS']);
  });
});
