// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NewProject } from '../src/pages/NewProject';

const lib = (over: object = {}) => ({
  id: 'L1', createdAt: '', kind: 'archive', title: 'Chaplin Fest', file: 'source.mp4', duration: 4646, width: 640, height: 480, status: 'ready',
  attribution: { title: 'Chaplin Fest', year: '1938', creator: 'Charlie Chaplin', license: 'Public Domain', sourceUrl: 'https://archive.org/details/c', sourceName: 'Internet Archive' },
  ...over,
});

type Call = { url: string; method: string; body?: any };
let calls: Call[] = [];
let handler: (c: Call) => unknown;

beforeEach(() => {
  calls = [];
  handler = (c) => {
    if (c.url === '/api/library') return [lib()];
    if (c.url === '/api/voices') return { voices: [{ id: 'onyx', label: 'Onyx' }, { id: 'coral', label: 'Coral' }], emotions: [{ id: 'auto', label: '자동' }, { id: 'warm', label: '따뜻' }], perspectives: [{ id: 'auto', label: '자동' }, { id: 'critique', label: '비평' }] };
    return {};
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const c: Call = { url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body };
    calls.push(c);
    return new Response(JSON.stringify(handler(c)), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
  // jsdom에는 미디어 재생이 없다.
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined) as any;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function addFirstClip() {
  render(<NewProject onCreated={() => undefined} />);
  fireEvent.click(await screen.findByRole('button', { name: '+ 사용' }));
  return screen.getByTestId('clip-0');
}

describe('NewProject', () => {
  it('adds a library item as a clip, fills work info and shows the selected total', async () => {
    const clip = await addFirstClip();
    fireEvent.change(within(clip).getByLabelText('시작(초)'), { target: { value: '60' } });
    fireEvent.change(within(clip).getByLabelText('끝(초)'), { target: { value: '150' } });
    expect(screen.getByTestId('total').textContent).toContain('1분 30초');
    expect((screen.getByLabelText('작품명 *') as HTMLInputElement).value).toBe('Chaplin Fest');
    expect((screen.getByLabelText('연도') as HTMLInputElement).value).toBe('1938');
  });

  it('blocks a selection over ten minutes', async () => {
    const clip = await addFirstClip();
    fireEvent.change(within(clip).getByLabelText('끝(초)'), { target: { value: '700' } });
    expect(screen.getByText(/10분을 넘어요/)).toBeTruthy();
    expect((screen.getByRole('button', { name: '초안 만들기' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('does not nest forms (the browser would submit the outer form on Enter)', async () => {
    const { container } = render(<NewProject onCreated={() => undefined} />);
    fireEvent.click(await screen.findByRole('tab', { name: /퍼블릭 도메인/ }));
    expect(container.querySelectorAll('form form').length).toBe(0);
  });

  it('searches when Enter is pressed in the search box', async () => {
    handler = ((prev) => (c: Call) =>
      c.url.startsWith('/api/pd/search') ? { englishQuery: 'chaplin', results: [{ source: 'archive', id: 'c1', title: 'Chaplin Short', license: 'Public Domain', sourceUrl: 'u' }] } : prev(c))(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.click(await screen.findByRole('tab', { name: /퍼블릭 도메인/ }));
    const box = screen.getByLabelText('영화 검색');
    fireEvent.change(box, { target: { value: '채플린' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByText('Chaplin Short')).toBeTruthy();
  });

  it('searches public domain films and starts an import', async () => {
    handler = ((prev) => (c: Call) => {
      if (c.url.startsWith('/api/pd/search')) return { englishQuery: 'chaplin', results: [{ source: 'archive', id: 'c1', title: 'Chaplin Short', year: '1915', license: 'Public Domain', sourceUrl: 'https://archive.org/details/c1' }] };
      if (c.url === '/api/pd/import') return lib({ id: 'L2', status: 'downloading', progress: 0 });
      return prev(c);
    })(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.click(await screen.findByRole('tab', { name: /퍼블릭 도메인/ }));
    fireEvent.change(screen.getByLabelText('영화 검색'), { target: { value: '채플린' } });
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    expect(await screen.findByText('Chaplin Short')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '가져오기' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/api/pd/import')?.body).toEqual({ source: 'archive', id: 'c1' }));
  });

  it('creates a project with clips, length and style', async () => {
    const created: string[] = [];
    handler = ((prev) => (c: Call) => (c.url === '/api/projects' ? { id: 'P1' } : prev(c)))(handler);
    render(<NewProject onCreated={(id) => created.push(id)} />);
    fireEvent.click(await screen.findByRole('button', { name: '+ 사용' }));
    const clip = screen.getByTestId('clip-0');
    fireEvent.change(within(clip).getByLabelText('시작(초)'), { target: { value: '10' } });
    fireEvent.change(within(clip).getByLabelText('끝(초)'), { target: { value: '100' } });
    fireEvent.change(await screen.findByLabelText('해설 시각'), { target: { value: 'critique' } });
    fireEvent.change(screen.getByLabelText('나레이션 비중'), { target: { value: '0.8' } });
    fireEvent.change(screen.getByLabelText('성우'), { target: { value: 'coral' } });
    fireEvent.change(screen.getByLabelText('감정'), { target: { value: 'warm' } });
    expect(screen.getByTestId('cost').textContent).toMatch(/약 [\d,]+원/);
    fireEvent.click(screen.getByRole('button', { name: '초안 만들기' }));
    await waitFor(() => expect(created).toEqual(['P1']));
    expect(calls.find((c) => c.url === '/api/projects')?.body).toMatchObject({
      clips: [{ libraryId: 'L1', start: 10, end: 100 }],
      targetSec: 60,
      work: { title: 'Chaplin Fest', year: '1938' },
      style: { perspective: 'critique', narrationShare: 0.8, voice: 'coral', emotion: 'warm' },
    });
  });

  it('offers to re-download a failed import', async () => {
    handler = ((prev) => (c: Call) => {
      if (c.url === '/api/library') return [lib({ status: 'error', error: '가져오기 실패: boom', origin: { source: 'archive', id: 'c' } })];
      if (c.url === '/api/library/L1/reimport') return lib({ id: 'L9', status: 'downloading' });
      return prev(c);
    })(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: '다시 받기' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/api/library/L1/reimport' && c.method === 'POST')).toBe(true));
  });

  it('does not start a project when Enter is pressed in a text field', async () => {
    handler = ((prev) => (c: Call) => (c.url === '/api/projects' ? { id: 'P1' } : prev(c)))(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: '+ 사용' }));
    const title = screen.getByLabelText('작품명 *');
    fireEvent.keyDown(title, { key: 'Enter' });
    fireEvent.submit(title.closest('form')!, {});
    expect(calls.some((c) => c.url === '/api/projects')).toBe(false);
  });

  it('requires a work title', async () => {
    handler = ((prev) => (c: Call) => (c.url === '/api/library' ? [lib({ attribution: undefined, kind: 'upload', title: '내 클립', duration: 120 })] : prev(c)))(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: '+ 사용' }));
    fireEvent.click(screen.getByRole('button', { name: '초안 만들기' }));
    expect(await screen.findByText('작품명을 입력해 주세요')).toBeTruthy();
    expect(calls.some((c) => c.url === '/api/projects')).toBe(false);
  });
});
