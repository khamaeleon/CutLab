// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { defaultRecipe } from '@cutlab/core';
import { New2 } from '../src/pages/New2';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); location.hash = ''; });

const recipe = { ...defaultRecipe({ videoId: 'yWTB4l5Tbng', url: 'https://www.youtube.com/watch?v=yWTB4l5Tbng', title: '참고', channel: '채널' }), targetSec: 96, avgCutSec: 2.8, analyzedBy: 'gemini' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

function mockFetch(style: 'ready' | 'error') {
  let polls = 0;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/uploads') return ok({ uploadId: 'u1' });
    if (url.startsWith('/api/uploads/')) return url.endsWith('/complete') ? ok({ id: 'lib', title: '원본', status: 'ready', duration: 60 }) : ok({ received: 1 });
    if (url === '/api/reference/style' && init?.method === 'POST') return ok({ status: 'analyzing', videoId: 'yWTB4l5Tbng' }, 202);
    if (url === '/api/reference/style/yWTB4l5Tbng') {
      polls++;
      if (polls < 2) return ok({ status: 'analyzing' });
      return style === 'ready' ? ok({ status: 'ready', recipe }) : ok({ status: 'error', error: '참고 숏츠를 분석하지 못했어요(403).' });
    }
    if (url === '/api/projects/quick') return ok({ id: 'p1' }, 202);
    return ok({});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const upload = () => fireEvent.change(document.querySelector('input[type=file][accept^="video"]')!, { target: { files: [new File(['x'], 'mine.mp4', { type: 'video/mp4' })] } });
const makeButton = () => screen.getByRole('button', { name: '편집안 만들기' }) as HTMLButtonElement;

it('참고 링크를 분석해 레시피를 보여 주고, 고친 레시피로 편집안을 요청한다', async () => {
  const fetchMock = mockFetch('ready');
  render(<New2 />);
  upload();
  fireEvent.change(screen.getByLabelText('참고 숏츠 링크'), { target: { value: 'https://youtu.be/yWTB4l5Tbng' } });
  fireEvent.click(screen.getByRole('button', { name: '분석' }));
  expect(await screen.findByText(/참고 숏츠를 보는 중/)).toBeTruthy();
  const target = await screen.findByLabelText('목표 길이(초)', {}, { timeout: 4000 }) as HTMLInputElement;
  expect(target.value).toBe('96');
  expect(document.querySelector('iframe')?.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/yWTB4l5Tbng');
  fireEvent.change(screen.getByLabelText('평균 컷 길이(초)'), { target: { value: '3' } });
  fireEvent.blur(screen.getByLabelText('평균 컷 길이(초)'));
  await waitFor(() => expect(makeButton().disabled).toBe(false));
  fireEvent.click(makeButton());
  await waitFor(() => expect(location.hash).toBe('#/p/p1'));
  const call = (fetchMock.mock.calls as unknown as Array<[string, RequestInit]>).find(([u]) => u === '/api/projects/quick')!;
  const body = JSON.parse(String(call[1].body));
  expect(body.libraryId).toBe('lib');
  expect(body.recipe.avgCutSec).toBe(3);
  expect(body.recipe.source.videoId).toBe('yWTB4l5Tbng');
});

it('숫자 칸은 입력하는 동안 그대로 두고, 칸을 벗어날 때 범위에 맞춘다', async () => {
  mockFetch('error');
  render(<New2 />);
  fireEvent.change(screen.getByLabelText('참고 숏츠 링크'), { target: { value: 'https://youtu.be/yWTB4l5Tbng' } });
  fireEvent.click(screen.getByRole('button', { name: '분석' }));
  fireEvent.click(await screen.findByRole('button', { name: '기본 레시피로 시작' }, { timeout: 4000 }));
  const target = screen.getByLabelText('목표 길이(초)') as HTMLInputElement;
  fireEvent.change(target, { target: { value: '4' } });
  expect(target.value).toBe('4');
  fireEvent.change(target, { target: { value: '45' } });
  fireEvent.blur(target);
  expect(target.value).toBe('45');
  fireEvent.change(target, { target: { value: '' } });
  fireEvent.blur(target);
  expect(target.value).toBe('45');
  fireEvent.change(target, { target: { value: '500' } });
  fireEvent.blur(target);
  expect(target.value).toBe('180');
  const cut = screen.getByLabelText('평균 컷 길이(초)') as HTMLInputElement;
  fireEvent.change(cut, { target: { value: '2.' } });
  expect(cut.value).toBe('2.');
});

it('편집안 만들기를 빠르게 두 번 눌러도 한 번만 요청한다', async () => {
  const fetchMock = mockFetch('error');
  render(<New2 />);
  upload();
  fireEvent.change(screen.getByLabelText('참고 숏츠 링크'), { target: { value: 'https://youtu.be/yWTB4l5Tbng' } });
  fireEvent.click(screen.getByRole('button', { name: '분석' }));
  fireEvent.click(await screen.findByRole('button', { name: '기본 레시피로 시작' }, { timeout: 4000 }));
  await waitFor(() => expect(makeButton().disabled).toBe(false));
  fireEvent.click(makeButton());
  fireEvent.click(makeButton());
  await waitFor(() => expect(location.hash).toBe('#/p/p1'));
  expect(fetchMock.mock.calls.filter(([u]) => u === '/api/projects/quick')).toHaveLength(1);
});

it('유튜브 링크가 아니면 분석할 수 없다고 알려 준다', () => {
  mockFetch('ready');
  render(<New2 />);
  fireEvent.change(screen.getByLabelText('참고 숏츠 링크'), { target: { value: 'https://example.com/x' } });
  expect((screen.getByRole('button', { name: '분석' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText('유튜브 영상 주소를 넣어 주세요')).toBeTruthy();
});

it('분석이 실패하면 오류와 함께 기본 레시피로 시작할 수 있다', async () => {
  mockFetch('error');
  render(<New2 />);
  upload();
  expect(makeButton().disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('참고 숏츠 링크'), { target: { value: 'https://www.youtube.com/shorts/yWTB4l5Tbng' } });
  fireEvent.click(screen.getByRole('button', { name: '분석' }));
  expect(await screen.findByText(/참고 숏츠를 분석하지 못했어요/, {}, { timeout: 4000 })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '기본 레시피로 시작' }));
  expect((screen.getByLabelText('목표 길이(초)') as HTMLInputElement).value).toBe('90');
  await waitFor(() => expect(makeButton().disabled).toBe(false));
});
