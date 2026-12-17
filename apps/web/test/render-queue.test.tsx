// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QuickCreate } from '../src/pages/QuickCreate';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('대기 중이면 순서를 보여 준다', async () => {
  const detail = { project: { id: 'p1', status: 'rendering', renderProgress: 0, renderQueue: 2 }, timeline: null };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(detail), { status: 200, headers: { 'content-type': 'application/json' } })));
  render(<QuickCreate id="p1" />);
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('대기 중 · 2번째'));
  expect(screen.getByRole('status').textContent).not.toContain('%');
  expect((document.querySelector('progress') as HTMLProgressElement).hasAttribute('value')).toBe(false);
});
