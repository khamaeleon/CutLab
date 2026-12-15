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
  it('leads to the three ways of creating a short', async () => {
    projects = [];
    render(<Home />);
    expect(screen.getByRole('link', { name: '영상 올리고 바로 만들기' }).getAttribute('href')).toBe('#/quick');
    expect(screen.getByRole('link', { name: '원터치로 시작하기' }).getAttribute('href')).toBe('#/quick');
    expect(screen.getByRole('link', { name: '단계별로 시작하기' }).getAttribute('href')).toBe('#/new');
    expect(screen.getByRole('link', { name: '편집실 열기' }).getAttribute('href')).toBe('#/new?mode=editor');
    expect(await screen.findByText('아직 만든 숏츠가 없어요. 첫 장면을 골라 보세요.')).toBeTruthy();
  });

  it('lists recent projects with links to the editor', async () => {
    projects = [{ id: 'p1', createdAt: '2026-12-10T10:00:00Z', work: { title: '네버랜드를 찾아서' }, status: 'done', costUsd: 0.1, titles: ['현실이 버거울수록', '동심을 잃지 말아야 하는 [이유]'] }];
    render(<Home />);
    const link = await screen.findByRole('link', { name: /동심을 잃지 말아야 하는 이유/ });
    expect(link.getAttribute('href')).toBe('#/p/p1');
    expect(screen.getByText('완료')).toBeTruthy();
  });

  it('does not show a timestamp-like work title as the work name', async () => {
    projects = [{ id: 'p2', createdAt: '2026-12-15T06:30:41Z', work: { title: '2026-12-15 15-30-41' }, status: 'draft', costUsd: 0 }];
    render(<Home />);
    expect(await screen.findByText('제목 없는 숏츠')).toBeTruthy();
    expect(screen.queryByText('2026-12-15 15-30-41')).toBeNull();
  });
});
