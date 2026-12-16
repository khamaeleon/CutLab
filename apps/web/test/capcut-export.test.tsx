// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CapcutExport } from '../src/editor/CapcutExport';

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
