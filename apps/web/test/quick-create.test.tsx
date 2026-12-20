// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickCreate } from '../src/pages/QuickCreate';

// 미리보기는 실제 Remotion 대신 받은 제목·레이아웃을 보여 주는 가짜로 바꾼다
vi.mock('@remotion/player', () => ({
  Player: ({ inputProps }: { inputProps: { timeline: { title: string[]; layout?: Record<string, unknown> } } }) => (
    <div data-testid="player" data-title={inputProps.timeline.title.join('|')} data-layout={JSON.stringify(inputProps.timeline.layout ?? {})} />
  ),
}));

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

it('작품 제목을 적으면 바로 만들기 요청에 함께 보낸다', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(
    url === '/api/uploads' ? { uploadId: 'u1' } : url.startsWith('/api/uploads/') && !url.endsWith('/complete') ? { received: 1 } : url.endsWith('/complete') ? { id: 'lib', title: '원본', status: 'ready', duration: 60 } : { id: 'project' }
  ), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  render(<QuickCreate />);
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'test.mp4', { type: 'video/mp4' })] } });
  fireEvent.change(screen.getByLabelText('작품 제목'), { target: { value: '교권보호국' } });
  await waitFor(() => expect((screen.getByRole('button', { name: '바로 만들기' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: '바로 만들기' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/projects/quick', expect.objectContaining({ body: JSON.stringify({ libraryId: 'lib', workTitle: '교권보호국' }) })));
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
  const video = screen.getByLabelText('원본 미리보기') as HTMLVideoElement;
  expect(video.getAttribute('src')).toBe('/api/library/lib/files/preview.mp4');
});

it('단계별 진행률: 끝난 단계 비중을 더하고 렌더링은 실제 %를 반영한다', async () => {
  const { quickProgress } = await import('../src/pages/QuickCreate');
  const base = { id: 'p', createdAt: '', prompt: '', work: { title: 't' }, costUsd: 0 } as never as import('../src/api').Project;
  const a = quickProgress({ ...base, status: 'analyzing', autoMusic: true });
  expect(a.steps.map((s) => s.state)).toEqual(['done', 'done', 'active', 'todo', 'todo', 'todo']);
  expect(a.total).toBe(30);
  const r = quickProgress({ ...base, status: 'rendering', renderProgress: 40 });
  expect(r.steps.map((s) => s.key)).not.toContain('music');
  expect(r.steps.at(-1)).toMatchObject({ state: 'active', pct: 40 });
  expect(r.total).toBe(Math.round((65 + 10) / 90 * 100));
  // 초안은 배경음악을 만들 차례면 배경음악 단계, 아니면 렌더링 단계에 있다
  expect(quickProgress({ ...base, status: 'draft', autoMusic: true }).steps.find((s) => s.state === 'active')?.key).toBe('music');
  expect(quickProgress({ ...base, status: 'draft', autoMusic: true, musicError: 'x' }).steps.find((s) => s.state === 'active')?.key).toBe('render');
});

it('만드는 동안 단계 목록을 보여 주고 편집 규칙은 숨긴다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
    project: { id: 'p1', createdAt: '', prompt: '', work: { title: 't' }, costUsd: 0, status: 'voicing', autoMusic: true }, timeline: null,
  }), { status: 200 })));
  render(<QuickCreate id="p1" />);
  expect(await screen.findByRole('progressbar', { name: '제작 진행' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe('50% · 내레이션 음성 진행 중');
  expect(screen.getByText('배경음악 만들기')).toBeTruthy();
  expect(screen.queryByRole('complementary', { name: '적용되는 편집 규칙' })).toBeNull();
});

it('완료 화면: 완료 문구·새 영상 버튼 없이, 영상 옆 편집기에서 제목·자막을 고쳐 다시 렌더링한다', async () => {
  const timeline = {
    version: 2, editingPreset: 'reference-story', format: 'story-recap', title: ['첫 줄', '[둘째 줄]'], workTitle: 't',
    source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
    segments: [{ id: 's1', type: 'narrate', src: [0, 4], narration: '안녕하세요 여러분', caption: 'auto' }],
    targetSec: 60, confirmed: true, overrides: [],
  };
  let status = 'done';
  const calls: Array<[string, string, unknown]> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push([url, init?.method ?? 'GET', init?.body ? JSON.parse(String(init.body)) : undefined]);
    if (url.endsWith('/render')) status = 'rendering';
    return new Response(JSON.stringify({ project: { id: 'p1', createdAt: '', prompt: '', work: { title: 't' }, costUsd: 0, status }, timeline, utterances: [] }), { status: 200 });
  }));
  render(<QuickCreate id="p1" />);
  fireEvent.click(await screen.findByRole('button', { name: '제목·자막 편집' }));
  expect(screen.queryByText('완료')).toBeNull();
  expect(screen.queryByText('새 영상 만들기')).toBeNull();
  const editor = screen.getByRole('complementary', { name: '제목·자막 편집' });
  expect(editor).toBeTruthy();
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '새 제목' } });
  expect((screen.getByLabelText('강조 제목') as HTMLInputElement).value).toBe('둘째 줄');
  expect(screen.getByText('없어요.')).toBeTruthy(); // 대사 자막 없음
  fireEvent.change(screen.getByLabelText('작품 제목'), { target: { value: '교권보호국' } });
  expect(JSON.parse(screen.getByTestId('player').dataset.layout!)).toMatchObject({ showBottom: true });
  // 편집 중에는 완성 영상 대신 미리보기가 보이고, 고친 제목이 바로 반영된다
  expect(document.querySelector('video.quick-result')).toBeNull();
  expect(screen.getByTestId('player').dataset.title).toBe('새 제목|[둘째 줄]');
  fireEvent.change(screen.getByLabelText('내레이션 자막 1'), { target: { value: '고친 자막' } });
  fireEvent.click(screen.getByRole('button', { name: '저장하고 다시 렌더링' }));
  await waitFor(() => expect(calls.some(([u]) => u.endsWith('/render'))).toBe(true));
  const saved = calls.find(([u, m]) => u.endsWith('/timeline') && m === 'PUT')![2] as { title: string[]; subtitleOverrides: Record<string, string> };
  expect(saved.title).toEqual(['새 제목', '[둘째 줄]']);
  expect(Object.values(saved.subtitleOverrides)).toEqual(['고친 자막']);
  expect((saved as unknown as { workTitle: string; layout: { showBottom?: boolean } }).workTitle).toBe('교권보호국');
  expect((saved as unknown as { layout: { showBottom?: boolean } }).layout.showBottom).toBe(true);
  expect(calls.map(([u]) => u).filter((u) => /timeline|confirm|render/.test(u))).toEqual(['/api/projects/p1/timeline', '/api/projects/p1/confirm', '/api/projects/p1/render']);
  expect(await screen.findByRole('progressbar', { name: '제작 진행' })).toBeTruthy();
});

it('편집기의 색상·폰트·위치 탭에서 바꾼 모양을 타임라인 layout으로 저장한다', async () => {
  const timeline = {
    version: 2, editingPreset: 'reference-story', format: 'story-recap', title: ['첫 줄', '둘째 줄'], workTitle: 't',
    source: { width: 1920, height: 1080, duration: 60, crop: [0, 0, 1920, 1080] },
    segments: [{ id: 's1', type: 'dialogue', src: [0, 4] }], targetSec: 60, confirmed: true, overrides: [],
    layout: { titleColor: '#ffffff' },
  };
  const calls: Array<[string, string, unknown]> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push([url, init?.method ?? 'GET', init?.body ? JSON.parse(String(init.body)) : undefined]);
    return new Response(JSON.stringify({ project: { id: 'p1', createdAt: '', prompt: '', work: { title: 't' }, costUsd: 0, status: 'done' }, timeline, utterances: [] }), { status: 200 });
  }));
  render(<QuickCreate id="p1" />);
  fireEvent.click(await screen.findByRole('button', { name: '제목·자막 편집' }));
  fireEvent.click(screen.getByRole('tab', { name: '색상·폰트·위치' }));
  expect((screen.getByLabelText('제목 색') as HTMLInputElement).value).toBe('#ffffff');
  fireEvent.input(screen.getByLabelText('제목 색'), { target: { value: '#ff0000' } });
  fireEvent.change(screen.getByLabelText('대사 자막 폰트'), { target: { value: 'Jua' } });
  fireEvent.change(screen.getByLabelText('제목 글자 크기'), { target: { value: '150' } });
  // 위치는 미리보기 위 배치 층에서 옮긴다(Shift+↑ = 50px)
  fireEvent.keyDown(screen.getByRole('slider', { name: '자막 위치' }), { key: 'ArrowUp', shiftKey: true });
  expect(JSON.parse(screen.getByTestId('player').dataset.layout!)).toMatchObject({ titleColor: '#ff0000', subtitleDy: -50 });
  fireEvent.click(screen.getByRole('button', { name: '저장하고 다시 렌더링' }));
  await waitFor(() => expect(calls.some(([u, m]) => u.endsWith('/timeline') && m === 'PUT')).toBe(true));
  const saved = calls.find(([u, m]) => u.endsWith('/timeline') && m === 'PUT')![2] as { layout: Record<string, unknown> };
  expect(saved.layout).toEqual({ titleColor: '#ff0000', subtitleFont: 'Jua', titleSize: 150, subtitleDy: -50 });
});

it('작품 제목을 TMDB에서 찾아 고르면 로고를 보여 주고 고른 작품을 함께 보낸다', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(
    url === '/api/tmdb/status' ? { configured: true }
      : url.startsWith('/api/tmdb/search') ? { results: [{ id: 7, mediaType: 'tv', title: '교권보호국', year: '2026', overview: '' }] }
      : url === '/api/tmdb/tv/7/logo' ? { logo: { url: 'https://image.tmdb.org/t/p/w500/ko.png', aspect: 2.5 } }
      : url === '/api/uploads' ? { uploadId: 'u1' } : url.startsWith('/api/uploads/') && !url.endsWith('/complete') ? { received: 1 } : url.endsWith('/complete') ? { id: 'lib', title: '원본', status: 'ready', duration: 60 } : { id: 'project' }
  ), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  render(<QuickCreate />);
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'test.mp4', { type: 'video/mp4' })] } });
  fireEvent.change(screen.getByLabelText('작품 제목'), { target: { value: '교권' } });
  fireEvent.click(await screen.findByRole('button', { name: 'TMDB 검색' }));
  fireEvent.click(await screen.findByRole('button', { name: /교권보호국/ }));
  expect(await screen.findByAltText('교권보호국 로고')).toBeTruthy();
  expect((screen.getByLabelText('작품 제목') as HTMLInputElement).value).toBe('교권보호국');
  await waitFor(() => expect((screen.getByRole('button', { name: '바로 만들기' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: '바로 만들기' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/projects/quick', expect.objectContaining({
    body: JSON.stringify({ libraryId: 'lib', workTitle: '교권보호국', tmdb: { mediaType: 'tv', id: 7 } }),
  })));
});

it('영상 종류를 고르면 요청에 함께 보내고, 오른쪽 규칙도 바뀐다', async () => {
  const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(
    url === '/api/uploads' ? { uploadId: 'u1' } : url.startsWith('/api/uploads/') && !url.endsWith('/complete') ? { received: 1 } : url.endsWith('/complete') ? { id: 'lib', title: '원본', status: 'ready', duration: 60 } : { id: 'project' }
  ), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  render(<QuickCreate />);
  expect((screen.getByRole('radio', { name: /줄거리 요약/ }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('radio', { name: /재미 요소/ }) as HTMLInputElement).disabled).toBe(false);
  expect((screen.getByRole('radio', { name: /정보성\(명장면\)/ }) as HTMLInputElement).disabled).toBe(false);
  fireEvent.click(screen.getByRole('radio', { name: /정보성\(명대사\)/ }));
  expect(screen.getByRole('complementary', { name: '적용되는 편집 규칙' }).textContent).toContain('순위표');
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'test.mp4', { type: 'video/mp4' })] } });
  await waitFor(() => expect((screen.getByRole('button', { name: '바로 만들기' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: '바로 만들기' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/projects/quick', expect.objectContaining({ body: JSON.stringify({ libraryId: 'lib', category: 'quotes' }) })));
});
