// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CapcutDraftButton } from '../src/editor/CapcutExport';
import { FolderList } from '../src/new/SourcePicker';
import { Settings } from '../src/pages/Settings';
import { UploadPanel } from '../src/editor/UploadPanel';
import { resetMeForTests } from '../src/me';

const NOTE = '업로드 한도는 하루 약 6편이고, 함께 쓰는 사람과 나눠 써요.';
const settings = { watchFolders: ['~/Movies'], uploadSlots: ['12:00'], extras: { commentCard: true, sfx: true, fx: true } };

function mockMe(me: object | 'fail') {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/me') return me === 'fail' ? new Response('{}', { status: 500 }) : new Response(JSON.stringify(me), { status: 200 });
    if (url === '/api/settings') return new Response(JSON.stringify(settings), { status: 200 });
    if (url === '/api/youtube/status') return new Response(JSON.stringify({ configured: true, connected: true }), { status: 200 });
    if (url === '/api/folders/files') return new Response(JSON.stringify({ files: [], missing: [] }), { status: 200 });
    return new Response('{}', { status: 200 });
  }));
}
const friend = { email: 'f@x.com', owner: false, shared: true };
const owner = { email: 'o@x.com', owner: true, shared: false };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetMeForTests(); });

describe('owner-only UI', () => {
  it('friend does not see the CapCut project button', async () => {
    mockMe(friend);
    render(<CapcutDraftButton id="p1" />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('button', { name: /CapCut 프로젝트로 보내기/ })).toBeNull();
  });
  it('owner sees the CapCut project button', async () => {
    mockMe(owner);
    render(<CapcutDraftButton id="p1" />);
    expect(await screen.findByRole('button', { name: /CapCut 프로젝트로 보내기/ })).toBeTruthy();
  });
  it('hides owner-only items when /api/me fails', async () => {
    mockMe('fail');
    render(<CapcutDraftButton id="p1" />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('button', { name: /CapCut 프로젝트로 보내기/ })).toBeNull();
  });
  it('friend has no 내 폴더 list and never asks for the folder files', async () => {
    mockMe(friend);
    render(<FolderList items={[]} onImported={() => undefined} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/설정한 영상 폴더의 파일/)).toBeNull();
    expect((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.some((c) => c[0] === '/api/folders/files')).toBe(false);
  });
  it('owner sees the folder list', async () => {
    mockMe(owner);
    render(<FolderList items={[]} onImported={() => undefined} />);
    expect(await screen.findByText(/설정한 영상 폴더의 파일/)).toBeTruthy();
  });
  it('friend has no 영상 폴더 section in settings; owner has', async () => {
    mockMe(friend);
    render(<Settings />);
    await screen.findByText('YouTube 연결');
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('영상 폴더')).toBeNull();
    cleanup(); resetMeForTests(); vi.unstubAllGlobals();
    mockMe(owner);
    render(<Settings />);
    expect(await screen.findByText('영상 폴더')).toBeTruthy();
  });
  it('shared shows the upload quota note in settings and upload panel; owner alone does not', async () => {
    mockMe(friend);
    render(<Settings />);
    expect(await screen.findByText(NOTE)).toBeTruthy();
    cleanup();
    render(<UploadPanel id="p1" onDone={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'YouTube에 올리기' }));
    expect(await screen.findByText(NOTE)).toBeTruthy();
    cleanup(); resetMeForTests(); vi.unstubAllGlobals();
    mockMe(owner);
    render(<Settings />);
    await screen.findByText('영상 폴더');
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});
