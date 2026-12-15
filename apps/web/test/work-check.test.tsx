// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WorkCheck } from '../src/new/WorkCheck';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('WorkCheck', () => {
  it('shows demand and how long shorts of the work have stayed up', async () => {
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify({
      query: '카지노', count: 2, topViews: 1810000, medianViews: 400000, oldCount: 1, oldest: '2024-01-01T00:00:00Z',
      demand: 'high', longevity: 'some', notes: ['수요가 높아요.'],
      top: [{ videoId: 'v', title: '참교육 장면', channel: 'ch', views: 1810000, publishedAt: '2024-01-01T00:00:00Z', url: 'https://youtube.com/shorts/v' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    render(<WorkCheck title="카지노" />);
    fireEvent.click(screen.getByRole('button', { name: '점검하기' }));
    expect(await screen.findByText('수요 높음')).toBeTruthy();
    expect(screen.getByText('일부만 남아 있음')).toBeTruthy();
    expect(screen.getByRole('link', { name: '참교육 장면' })).toBeTruthy();
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/work-check?title=%EC%B9%B4%EC%A7%80%EB%85%B8');
  });
  it('needs a work title first', () => {
    render(<WorkCheck title=" " />);
    expect((screen.getByRole('button', { name: '점검하기' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('reference count format', () => {
  it('reads large numbers the Korean way', async () => {
    const { count } = await import('../src/new/ReferenceShorts');
    expect([count(4493), count(223_300), count(51_202_000), count(180_000_000)]).toEqual(['4,493', '22.3만', '5,120만', '1.8억']);
  });
});
