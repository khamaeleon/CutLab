// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Home } from '../src/pages/Home';

let projects: unknown[] = [];
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(projects), { headers: { 'content-type': 'application/json' } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Home', () => {
  it('leads to creating a new short', async () => {
    projects = [];
    render(<Home />);
    const cta = screen.getByRole('link', { name: '새 숏츠 만들기' });
    expect(cta.getAttribute('href')).toBe('#/new');
    expect(await screen.findByText('아직 만든 숏츠가 없어요. 첫 장면을 골라 보세요.')).toBeTruthy();
  });

  it('lists recent projects with links to the editor', async () => {
    projects = [{ id: 'p1', createdAt: '2026-12-10T10:00:00Z', work: { title: '네버랜드를 찾아서' }, status: 'done', costUsd: 0.1, titles: ['현실이 버거울수록', '동심을 잃지 말아야 하는 [이유]'] }];
    render(<Home />);
    const link = await screen.findByRole('link', { name: /동심을 잃지 말아야 하는 이유/ });
    expect(link.getAttribute('href')).toBe('#/p/p1');
  });
});
