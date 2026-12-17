// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickCreate } from '../src/pages/QuickCreate';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('업로드 준비 후 바로 만들기를 요청한다', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(
    url === '/api/uploads' ? { uploadId: 'u1' } : url.startsWith('/api/uploads/') && !url.endsWith('/complete') ? { received: 1 } : url.endsWith('/complete') ? { id: 'lib', title: '원본', status: 'ready', duration: 60 } : { id: 'project' }
  ), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  render(<QuickCreate />);
  expect((screen.getByRole('button', { name: '바로 만들기' }) as HTMLButtonElement).disabled).toBe(true);
  const input = document.querySelector('input[type=file]')!;
  fireEvent.change(input, { target: { files: [new File(['x'], 'test.mp4', { type: 'video/mp4' })] } });
  await waitFor(() => expect((screen.getByRole('button', { name: '바로 만들기' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: '바로 만들기' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/projects/quick', expect.objectContaining({ method: 'POST', body: JSON.stringify({ libraryId: 'lib' }) })));
});

it('오른쪽에 적용 규칙을 보여 주고, 배경음악을 고르면 함께 보낸다', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(
    url === '/api/uploads' ? { uploadId: 'u1' } : url.startsWith('/api/uploads/') && !url.endsWith('/complete') ? { received: 1 } : url.endsWith('/complete') ? { id: 'lib', title: '원본', status: 'ready', duration: 60 } : { id: 'project' }
  ), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  render(<QuickCreate />);
  const guide = screen.getByRole('complementary', { name: '적용되는 편집 규칙' });
  for (const heading of ['출력', '구성 순서', '화면', '제목', '자막', '내레이션', '배경음악(선택)']) {
    expect(guide.textContent).toContain(heading);
  }
  expect(guide.textContent).toContain('훅');
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'test.mp4', { type: 'video/mp4' })] } });
  fireEvent.change(screen.getByLabelText('배경음악 파일'), { target: { files: [new File(['m'], 'bgm.mp3', { type: 'audio/mpeg' })] } });
  expect(screen.getByText('bgm.mp3')).toBeTruthy();
  await waitFor(() => expect((screen.getByRole('button', { name: '바로 만들기' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: '바로 만들기' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/projects/quick', expect.objectContaining({ method: 'POST' })));
  const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
  const body = calls.find(([u]) => u === '/api/projects/quick')![1].body as FormData;
  expect(body.get('libraryId')).toBe('lib');
  expect((body.get('music') as File).name).toBe('bgm.mp3');
});

it('영상을 올리는 동안 상태바를 보여 준다', async () => {
  let finish!: () => void;
  const gate = new Promise<void>((r) => { finish = r; });
  const fetchMock = vi.fn(async (url: string) => {
    if (url === '/api/uploads') return new Response(JSON.stringify({ uploadId: 'u1' }), { status: 200 });
    if (!url.endsWith('/complete')) { await gate; return new Response(JSON.stringify({ received: 1 }), { status: 200 }); }
    return new Response(JSON.stringify({ id: 'lib', title: '원본', status: 'ready', duration: 60 }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<QuickCreate />);
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'test.mp4', { type: 'video/mp4' })] } });
  const bar = await screen.findByRole('progressbar', { name: '업로드 진행' });
  expect(bar.getAttribute('value')).toBe('0');
  expect(screen.getByText(/올리는 중 · 0%/)).toBeTruthy();
  finish();
  await waitFor(() => expect(screen.queryByRole('progressbar', { name: '업로드 진행' })).toBeNull());
  expect(screen.getByText('원본 · 준비 완료')).toBeTruthy();
});
