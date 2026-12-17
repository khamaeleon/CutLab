// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CapcutExport } from '../src/editor/CapcutExport';
import { resetMeForTests } from '../src/me';

afterEach(cleanup);

describe('CapcutExport', () => {
  it('asks the server to make the CapCut files when they are not ready', () => {
    const onExport = vi.fn();
    render(<CapcutExport id="p1" title="작품" ready={false} onExport={onExport} />);
    fireEvent.click(screen.getByRole('button', { name: 'CapCut용 영상+SRT 만들기' }));
    expect(onExport).toHaveBeenCalled();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('offers the clean video and the SRT file once ready', () => {
    render(<CapcutExport id="p1" title="작품" ready onExport={() => undefined} />);
    const video = screen.getByRole('link', { name: 'CapCut용 영상' });
    expect(video.getAttribute('href')).toBe('/api/projects/p1/files/output-clean.mp4');
    expect(video.getAttribute('download')).toBe('작품-자막없음.mp4');
    const srt = screen.getByRole('link', { name: '자막(SRT)' });
    expect(srt.getAttribute('href')).toBe('/api/projects/p1/files/subtitles.srt');
    expect(srt.getAttribute('download')).toBe('작품.srt');
  });
});

describe('CapcutDraftButton', () => {
  afterEach(() => { vi.unstubAllGlobals(); resetMeForTests(); });
  it('CapCut 프로젝트를 만들고 이름을 알려 준다. 실패하면 서버 메시지를 보여 준다', async () => {
    const { CapcutDraftButton } = await import('../src/editor/CapcutExport');
    const { waitFor } = await import('@testing-library/react');
    let ok = false;
    const fetchMock = vi.fn(async (url: string) => url === '/api/me' ? new Response(JSON.stringify({ email: 'o@x.com', owner: true, shared: false }), { status: 200 }) : ok
      ? new Response(JSON.stringify({ name: 'CutLab_작품_1', folder: '/x', duration: 90 }), { status: 200 })
      : new Response(JSON.stringify({ message: 'CapCut을 완전히 종료한 뒤 다시 눌러 주세요' }), { status: 409 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<CapcutDraftButton id="p1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'CapCut 프로젝트로 보내기' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('종료'));
    ok = true;
    fireEvent.click(screen.getByRole('button', { name: 'CapCut 프로젝트로 보내기' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('CutLab_작품_1'));
    expect(fetchMock).toHaveBeenCalledWith('/api/projects/p1/capcut-draft', expect.objectContaining({ method: 'POST' }));
  });
});
