// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickCreate } from '../src/pages/QuickCreate';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('업로드 준비 후 바로 만들기를 요청한다', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(
    url === '/api/library' ? { id: 'lib', title: '원본', status: 'ready', duration: 60 } : { id: 'project' }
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
