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
    if (c.url === '/api/library') return c.method === 'POST' ? lib() : [lib()];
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

/** 1단계에서 영상 파일을 고른다(고르면 바로 클립이 된다). */
async function pickFile() {
  const input = await screen.findByLabelText('클립 파일');
  fireEvent.change(input, { target: { files: [new File(['x'], 'clip.mp4', { type: 'video/mp4' })] } });
  await screen.findByText(/고른 클립 1개/);
}

async function addFirstClip() {
  render(<NewProject onCreated={() => undefined} />);
  await pickFile();
  return screen.getByTestId('clip-0');
}


/** 구간 손잡이(슬라이더)를 키보드로 원하는 초까지 옮긴다. */
function slideTo(el: HTMLElement, target: number) {
  for (let i = 0; i < 2000; i++) {
    const now = Number(el.getAttribute('aria-valuenow'));
    const d = target - now;
    if (Math.abs(d) < 0.05) return;
    const big = Math.abs(d) >= 10;
    const mid = Math.abs(d) >= 1;
    const key = big ? (d > 0 ? 'PageUp' : 'PageDown') : d > 0 ? 'ArrowRight' : 'ArrowLeft';
    fireEvent.keyDown(el, { key, shiftKey: !big && mid });
  }
}

describe('NewProject', () => {
  it('does not nest forms (the browser would submit the outer form on Enter)', async () => {
    const { container } = render(<NewProject onCreated={() => undefined} />);
    await screen.findByLabelText('클립 파일');
    expect(container.querySelectorAll('form form').length).toBe(0);
  });

  // 1단계 화면 개편으로 퍼블릭 도메인 탭이 빠졌어요(SourcePicker의 PdSearch는 남아 있음). 탭을 다시 넣으면 살려 주세요.
  it.skip('searches when Enter is pressed in the search box', async () => {
    handler = ((prev) => (c: Call) =>
      c.url.startsWith('/api/pd/search') ? { englishQuery: 'chaplin', results: [{ source: 'archive', id: 'c1', title: 'Chaplin Short', license: 'Public Domain', sourceUrl: 'u' }] } : prev(c))(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.click(await screen.findByRole('tab', { name: /퍼블릭 도메인/ }));
    const box = screen.getByLabelText('영화 검색');
    fireEvent.change(box, { target: { value: '채플린' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByText('Chaplin Short')).toBeTruthy();
  });

  // 1단계 화면 개편으로 퍼블릭 도메인 탭이 빠졌어요(SourcePicker의 PdSearch는 남아 있음). 탭을 다시 넣으면 살려 주세요.
  it.skip('searches public domain films and starts an import', async () => {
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

  // 1단계 화면 개편으로 퍼블릭 도메인 탭이 빠졌어요(SourcePicker의 PdSearch는 남아 있음). 탭을 다시 넣으면 살려 주세요.
  it.skip('uses a public domain film as soon as it finishes downloading', async () => {
    let done = false;
    handler = ((prev) => (c: Call) => {
      if (c.url.startsWith('/api/pd/search')) return { englishQuery: 'chaplin', results: [{ source: 'archive', id: 'c1', title: 'Chaplin Short', license: 'Public Domain', sourceUrl: 'u' }] };
      if (c.url === '/api/pd/import') return lib({ id: 'L2', status: 'downloading', progress: 0, file: undefined });
      if (c.url === '/api/library' && c.method === 'GET') return calls.some((x) => x.url === '/api/pd/import') ? [lib({ id: 'L2', status: done ? 'ready' : 'downloading', file: done ? 'source.mp4' : undefined, progress: 40 })] : [];
      return prev(c);
    })(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.click(await screen.findByRole('tab', { name: /퍼블릭 도메인/ }));
    fireEvent.change(screen.getByLabelText('영화 검색'), { target: { value: '채플린' } });
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    fireEvent.click(await screen.findByRole('button', { name: '가져오기' }));
    expect(await screen.findByText(/받는 중 40%/)).toBeTruthy();
    expect(screen.getByText(/고른 클립 0개/)).toBeTruthy();
    done = true;
    expect(await screen.findByText(/고른 클립 1개/, {}, { timeout: 4000 })).toBeTruthy();
  }, 10000);

  it('uses a picked file right away and lets you take it back out', async () => {
    render(<NewProject onCreated={() => undefined} />);
    expect(screen.queryByRole('button', { name: '+ 사용' })).toBeNull();
    await pickFile();
    expect(calls.some((c) => c.url === '/api/library' && c.method === 'POST')).toBe(true);
    // 고른 영상이 업로드 자리에 미리보기로 보이고, 삭제하면 다시 고르기 버튼만 남는다
    const preview = screen.getByLabelText('Chaplin Fest 미리보기') as HTMLVideoElement;
    expect(preview.getAttribute('src')).toBe('/api/library/L1/files/preview.mp4#t=0');
    expect(screen.getByText('영상 하나 더 추가하기')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '1번 영상 삭제' }));
    expect(await screen.findByText(/고른 클립 0개/)).toBeTruthy();
    expect(screen.queryByLabelText('Chaplin Fest 미리보기')).toBeNull();
    expect(screen.getByText('영상을 여기에 끌어 놓거나')).toBeTruthy();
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

  const suggestion = {
    work: { title: 'Chaplin Fest', titleSource: 'pd', year: '1938', director: 'Charlie Chaplin', characters: [{ name: '찰리', note: '중절모 쓴 남자' }], synopsis: '남자가 공장에서 일한다' },
    recognized: { title: '모던 타임즈', year: '1936', director: '찰리 채플린', cast: ['찰리 채플린'] },
    prompt: '기계에 휘말리는 순간을 중심으로',
    targetSec: 60,
    style: { perspective: 'critique', narrationShare: 0.8, emotion: 'warm', voice: 'coral' },
  };
  /** prepare → 준비 중 → setup 흐름을 흉내 낸다. AI 추천은 단계의 버튼으로 요청할 때만 온다(/suggest). */
  function withPrepare(opts: { suggestError?: string } = {}) {
    let polls = 0;
    handler = ((prev) => (c: Call) => {
      if (c.url === '/api/ai/providers') return { chatgpt: true, claude: false, gemini: false };
      if (c.url === '/api/projects/P1/suggest') return suggestion;
      if (c.url === '/api/projects/prepare') return { id: 'P1', status: 'uploaded' };
      if (c.url === '/api/projects/P1') {
        polls++;
        const ready = polls > 1;
        return {
          project: { id: 'P1', status: ready ? 'setup' : 'transcribing', suggestError: ready ? opts.suggestError : undefined, work: { title: '' }, clips: [{ libraryId: 'L1', start: 10, end: 100 }], costUsd: 0 },
          timeline: null,
          suggestion: ready && !opts.suggestError ? suggestion : null,
        };
      }
      if (c.url === '/api/projects/P1/start') return { ok: true };
      return prev(c);
    })(handler);
  }
  /** 다음 버튼이 눌릴 수 있을 때까지(영상 준비가 끝날 때까지) 기다린다. */
  async function waitNext() {
    await waitFor(() => expect((screen.getByRole('button', { name: '다음' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 5000 });
  }
  /** 지금 단계의 "AI 추천"을 눌러 ChatGPT 추천을 받고 적용한다. */
  async function applyAi() {
    // 준비가 끝나면 버튼이 다시 그려질 수 있어 매번 새로 찾는다
    await waitFor(() => expect((screen.getByRole('button', { name: /AI 추천$/ }) as HTMLButtonElement).disabled).toBe(false), { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: /AI 추천$/ }));
    fireEvent.click(screen.getAllByRole('button', { name: '이 AI로 추천 요청' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: '이 추천 적용' }, { timeout: 5000 }));
  }
  async function toStep2() {
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    const clip = await screen.findByTestId('clip-0');
    slideTo(within(clip).getByRole('slider', { name: '구간 시작' }), 10);
    slideTo(within(clip).getByRole('slider', { name: '구간 끝' }), 100);
  }

  it('moves step by step and only allows Next when the step is complete', async () => {
    render(<NewProject onCreated={() => undefined} />);
    const next = await screen.findByRole('button', { name: '다음' });
    expect((next as HTMLButtonElement).disabled).toBe(true);
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    const clip = await screen.findByTestId('clip-0');
    slideTo(within(clip).getByRole('slider', { name: '구간 끝' }), 700);
    expect(screen.getByText(/10분을 넘어요/)).toBeTruthy();
    expect((screen.getByRole('button', { name: '다음' }) as HTMLButtonElement).disabled).toBe(true);
    slideTo(within(clip).getByRole('slider', { name: '구간 끝' }), 90);
    expect(screen.getByTestId('total').textContent).toContain('1분 30초');
    fireEvent.click(screen.getByRole('button', { name: '이전' }));
    expect(await screen.findByRole('heading', { name: '영상 소스 선택' })).toBeTruthy();
  });

  it('prepares after the clip step and fills inputs only when the AI recommendation is applied', async () => {
    withPrepare();
    render(<NewProject onCreated={() => undefined} />);
    await toStep2();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/api/projects/prepare')?.body).toMatchObject({ clips: [{ libraryId: 'L1', start: 10, end: 100 }] }));
    // 준비가 끝나도 입력값은 자동으로 바뀌지 않는다
    await waitNext();
    expect((screen.getByLabelText('작품명 *') as HTMLInputElement).value).toBe('');
    expect(calls.some((c) => c.url.endsWith('/suggest'))).toBe(false);
    await applyAi();
    expect(calls.find((c) => c.url === '/api/projects/P1/suggest')?.body).toEqual({ provider: 'chatgpt' });
    expect((screen.getByLabelText('등장인물 (한 줄에 "이름: 설명")') as HTMLTextAreaElement).value).toBe('찰리: 중절모 쓴 남자');
    expect((screen.getByLabelText('작품명 *') as HTMLInputElement).value).toBe('Chaplin Fest');
    expect(screen.getByText(/모던 타임즈/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '추정 적용' }));
    expect((screen.getByLabelText('작품명 *') as HTMLInputElement).value).toBe('모던 타임즈');
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect((screen.getByLabelText('해설 시각') as HTMLSelectElement).value).not.toBe('critique');
    await applyAi();
    expect((screen.getByLabelText('해설 시각') as HTMLSelectElement).value).toBe('critique');
    expect((screen.getByLabelText('성우') as HTMLSelectElement).value).toBe('coral');
  }, 15000);

  it('does not overwrite fields the user already typed', async () => {
    withPrepare();
    render(<NewProject onCreated={() => undefined} />);
    await toStep2();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    const memo = await screen.findByLabelText('줄거리 메모');
    fireEvent.change(memo, { target: { value: '내 메모' } });
    await screen.findByText(/모던 타임즈/, undefined, { timeout: 5000 });
    expect((memo as HTMLTextAreaElement).value).toBe('내 메모');
  }, 15000);

  it('lets the user continue by hand when the suggestion fails, and starts with the reviewed inputs', async () => {
    const created: string[] = [];
    withPrepare({ suggestError: 'quota' });
    handler = ((prev) => (c: Call) => { if (c.url !== '/api/library') return prev(c); const it = lib({ attribution: undefined, kind: 'upload', title: '내 클립', duration: 120 }); return c.method === 'POST' ? it : [it]; })(handler);
    render(<NewProject onCreated={(id) => created.push(id)} />);
    await toStep2();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await waitNext();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(await screen.findByText('작품명을 입력해 주세요')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('작품명 *'), { target: { value: '내 영화' } });
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(screen.getByTestId('cost').textContent).toMatch(/약 [\d,]+원/);
    fireEvent.click(screen.getByRole('button', { name: '초안 만들기' }));
    await waitFor(() => expect(created).toEqual(['P1']));
    expect(calls.find((c) => c.url === '/api/projects/P1/start')?.body).toMatchObject({ work: { title: '내 영화' }, targetSec: 60 });
  }, 15000);

  it('does not start anything when Enter is pressed in a text field', async () => {
    withPrepare();
    render(<NewProject onCreated={() => undefined} />);
    await toStep2();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    const title = await screen.findByLabelText('작품명 *');
    fireEvent.keyDown(title, { key: 'Enter' });
    fireEvent.submit(title.closest('form')!, {});
    expect(calls.some((c) => c.url.endsWith('/start'))).toBe(false);
  });

  async function toScreenStep() {
    await toStep2();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.change(await screen.findByLabelText('작품명 *'), { target: { value: 'Chaplin Fest' } });
    await waitNext();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
  }

  it('sets positions, colours and focus in the screen step and sends them', async () => {
    const created: string[] = [];
    withPrepare();
    render(<NewProject onCreated={(id) => created.push(id)} />);
    // 위치 조절은 5단계에서만
    await screen.findByLabelText('클립 파일');
    expect(screen.queryByRole('slider', { name: '상단 제목 위치' })).toBeNull();
    await toScreenStep();
    expect(screen.getByRole('heading', { name: '화면 구성' })).toBeTruthy();
    const title = screen.getByRole('slider', { name: '상단 제목 위치' });
    const before = Number(title.getAttribute('aria-valuenow'));
    for (let i = 0; i < 3; i++) fireEvent.keyDown(title, { key: 'ArrowDown' });
    expect(Number(title.getAttribute('aria-valuenow'))).toBe(before + 30);
    fireEvent.keyDown(screen.getByRole('slider', { name: '자막 위치' }), { key: 'ArrowUp', shiftKey: true });
    fireEvent.keyDown(screen.getByRole('slider', { name: '영상 위치' }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('radio', { name: '배경색 남색' }));
    fireEvent.keyDown(screen.getByRole('slider', { name: '영상 포커스' }), { key: 'ArrowLeft' });
    fireEvent.change(screen.getByLabelText('내레이션 자막 색'), { target: { value: '#ffffff' } });
    fireEvent.click(screen.getByRole('radio', { name: '강조 색 노랑' }));
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.click(screen.getByRole('button', { name: '초안 만들기' }));
    await waitFor(() => expect(created).toEqual(['P1']));
    expect(calls.find((c) => c.url === '/api/projects/P1/start')?.body.style.layout).toEqual({
      titleDy: 30, subtitleDy: -50, videoDy: 10, background: '#0b1f3a', focusX: 0.45, subtitleColor: '#ffffff', accentColor: '#ffd600',
    });
  }, 15000);

  it('resets the screen layout to the default', async () => {
    withPrepare();
    render(<NewProject onCreated={() => undefined} />);
    await toScreenStep();
    const title = screen.getByRole('slider', { name: '상단 제목 위치' });
    const before = title.getAttribute('aria-valuenow');
    fireEvent.keyDown(title, { key: 'ArrowDown' });
    fireEvent.change(screen.getByLabelText('내레이션 자막 색'), { target: { value: '#ffffff' } });
    fireEvent.click(screen.getByRole('button', { name: '화면 구성 기본으로' }));
    expect(title.getAttribute('aria-valuenow')).toBe(before);
    expect((screen.getByLabelText('내레이션 자막 색') as HTMLInputElement).value).toBe('#ffd600');
  }, 15000);

  // 1단계 화면 개편으로 내 폴더 탭이 빠졌어요(SourcePicker의 FolderList는 남아 있음). 탭을 다시 넣으면 살려 주세요.
  it.skip('imports a video from my folder', async () => {
    handler = ((prev) => (c: Call) => {
      if (c.url === '/api/folders/files') return { files: [{ name: '녹화.mp4', path: '/Users/me/Movies/녹화.mp4', folder: '/Users/me/Movies', size: 1000, mtime: '', imported: false }], missing: [] };
      if (c.url === '/api/library/local') return lib({ id: 'L3' });
      return prev(c);
    })(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.click(await screen.findByRole('tab', { name: /내 폴더/ }));
    fireEvent.click(await screen.findByRole('button', { name: '녹화.mp4 사용' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/api/library/local')?.body).toEqual({ path: '/Users/me/Movies/녹화.mp4' }));
    expect(await screen.findByText(/고른 클립 1개/)).toBeTruthy();
  });

  it('shows reference shorts next to the upload with views and subscribers only', async () => {
    handler = ((prev) => (c: Call) =>
      c.url.startsWith('/api/youtube/search')
        ? { results: [{ videoId: 'abc123', title: '차무식 참교육', channel: '드라마 파기', description: '', views: 1_810_000, durationSec: 58, url: 'https://youtube.com/shorts/abc123', likes: 42000, comments: 310, subscribers: 32000, publishedAt: '2025-01-02T00:00:00Z' }] }
        : prev(c))(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.change(await screen.findByLabelText('참고 숏츠 검색'), { target: { value: '카지노' } });
    fireEvent.click(screen.getByRole('button', { name: '숏츠 검색' }));
    expect(await screen.findByRole('link', { name: '차무식 참교육' })).toBeTruthy();
    expect(screen.getByText(/구독자 3\.2만명/)).toBeTruthy();
    expect(screen.getByText('181만')).toBeTruthy();
    expect(screen.getByText('57배')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '참고로 고르기' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: '조회수순' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('order=viewCount'))).toBe(true));
  });

  // 참고 숏츠 고르기(ReferencePicker)는 1단계에서 빠졌어요. 지금 1단계 참고 숏츠는 정보만 보여 줘요(ReferenceShorts).
  it.skip('picks a reference short and sends it with prepare', async () => {
    withPrepare();
    handler = ((prev) => (c: Call) =>
      c.url.startsWith('/api/youtube/search')
        ? { results: [{ videoId: 'abc123', title: '아빠가 몰래 한 일', channel: '드라마 파기', description: '', views: 1200000, durationSec: 58, url: 'https://youtube.com/shorts/abc123' }] }
        : prev(c))(handler);
    render(<NewProject onCreated={() => undefined} />);
    fireEvent.change(await screen.findByLabelText('참고 숏츠 검색'), { target: { value: '드라마' } });
    fireEvent.click(screen.getByRole('button', { name: '숏츠 검색' }));
    fireEvent.click(await screen.findByRole('button', { name: '참고로 고르기' }));
    expect(screen.getAllByText(/참고: 아빠가 몰래 한 일/).length).toBeGreaterThan(0);
    await toStep2();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/api/projects/prepare')?.body.reference).toMatchObject({ videoId: 'abc123' }));
  });

  /** 참고 숏츠를 고르는 단계까지(작품 추정 응답 포함) */
  function withReference() {
    handler = ((prev) => (c: Call) => {
      if (c.url.startsWith('/api/youtube/search'))
        return { results: [{ videoId: 'abc123', title: '꼬마가 돌아오는 순간', channel: '명장면', description: '', views: 1200000, durationSec: 58, url: 'https://youtube.com/shorts/abc123' }] };
      if (c.url === '/api/reference/identify')
        return { work: { title: '키드', originalTitle: 'The Kid', year: '1921', scene: '아이를 되찾는 장면', query: 'The Kid 1921' }, results: [{ source: 'archive', id: 'kid', title: 'The Kid (1921)', year: '1921', license: 'Public Domain', sourceUrl: 'https://archive.org/details/kid' }] };
      if (c.url === '/api/pd/import') return lib({ id: 'L1', status: 'ready' });
      return prev(c);
    })(handler);
  }
  async function chooseReference() {
    fireEvent.change(await screen.findByLabelText('참고 숏츠 검색'), { target: { value: '키드' } });
    fireEvent.click(screen.getByRole('button', { name: '숏츠 검색' }));
    fireEvent.click(await screen.findByRole('button', { name: '참고로 고르기' }));
  }

  // 참고 숏츠 고르기(ReferencePicker)는 1단계에서 빠졌어요. 지금 1단계 참고 숏츠는 정보만 보여 줘요(ReferenceShorts).
  it.skip('finds the public domain original of the reference scene and uses it', async () => {
    withReference();
    render(<NewProject onCreated={() => undefined} />);
    await chooseReference();
    expect(await screen.findByText(/아이를 되찾는 장면/)).toBeTruthy();
    expect(calls.find((c) => c.url === '/api/reference/identify')?.body).toMatchObject({ title: '꼬마가 돌아오는 순간', channel: '명장면' });
    fireEvent.click(screen.getByRole('button', { name: 'The Kid (1921) 원본 가져오기' }));
    expect(await screen.findByText(/고른 클립 1개/)).toBeTruthy();
    expect(calls.find((c) => c.url === '/api/pd/import')?.body).toEqual({ source: 'archive', id: 'kid' });
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(await screen.findByText(/참고 숏츠 장면: “아이를 되찾는 장면”/)).toBeTruthy();
  });

  // 참고 숏츠 고르기(ReferencePicker)는 1단계에서 빠졌어요. 지금 1단계 참고 숏츠는 정보만 보여 줘요(ReferenceShorts).
  it.skip('shows the reference next to the screen layout and saves it as a template', async () => {
    withPrepare();
    withReference();
    const prev = handler;
    let saved: any[] = [];
    handler = (c: Call) => {
      if (c.url === '/api/settings' && c.method === 'PUT') return (saved = c.body.layoutTemplates), { layoutTemplates: saved };
      if (c.url === '/api/settings') return { layoutTemplates: [{ id: 'old', name: '남색', layout: { background: '#0b1f3a' } }] };
      return prev(c);
    };
    render(<NewProject onCreated={() => undefined} />);
    await chooseReference();
    await toScreenStep();
    expect(screen.getByTitle('참고 숏츠: 꼬마가 돌아오는 순간')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: '남색 적용' }));
    expect((screen.getByRole('radio', { name: '배경색 남색' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('템플릿 이름') as HTMLInputElement).value).toBe('꼬마가 돌아오는 순간');
    fireEvent.click(screen.getByRole('button', { name: '지금 구성 저장' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1]).toMatchObject({ name: '꼬마가 돌아오는 순간', layout: { background: '#0b1f3a' }, source: { videoId: 'abc123' } });
  }, 15000);
});

describe('NewProject review fixes', () => {
  /** P1(첫 준비)·P2(다시 준비) 두 프로젝트를 흉내 낸다. */
  function twoProjects(o: { p1Status?: string; p2Error?: string } = {}) {
    const polls: Record<string, number> = {};
    let prepares = 0;
    handler = ((prev) => (c: Call) => {
      if (c.url === '/api/ai/providers') return { chatgpt: true, claude: false, gemini: false };
      if (c.url === '/api/projects/P1/suggest') return { work: { title: 'Inception', titleSource: 'file', synopsis: '꿈속 장면' }, prompt: '', targetSec: 60, style: { perspective: 'auto', narrationShare: 'auto', emotion: 'auto' } };
      if (c.url === '/api/projects/prepare') return { id: ++prepares === 1 ? 'P1' : 'P2', status: 'uploaded' };
      const m = /^\/api\/projects\/(P\d)$/.exec(c.url);
      if (m) {
        const id = m[1];
        polls[id] = (polls[id] ?? 0) + 1;
        const ready = polls[id] > 1;
        const status = id === 'P1' && o.p1Status && !retried ? o.p1Status : ready ? 'setup' : 'transcribing';
        return {
          project: { id, status, error: status === 'error' ? '준비 실패: boom' : undefined, suggestError: id === 'P2' && ready ? o.p2Error : undefined, work: { title: '' }, clips: [{ libraryId: 'L1', start: 10, end: 100 }], costUsd: 0 },
          timeline: null,
          suggestion: ready && status === 'setup' && !(id === 'P2' && o.p2Error) ? { work: { title: 'Inception', titleSource: 'file', synopsis: '꿈속 장면' }, prompt: '', targetSec: 60, style: { perspective: 'auto', narrationShare: 'auto', emotion: 'auto' } } : null,
        };
      }
      if (c.url === '/api/projects/P1/retry') {
        retried = true;
        polls.P1 = 0;
        return { ok: true };
      }
      return prev(c);
    })(handler);
    let retried = false;
  }
  async function applyAiReview() {
    // 준비가 끝나면 버튼이 다시 그려질 수 있어 매번 새로 찾는다
    await waitFor(() => expect((screen.getByRole('button', { name: /AI 추천$/ }) as HTMLButtonElement).disabled).toBe(false), { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: /AI 추천$/ }));
    fireEvent.click(screen.getAllByRole('button', { name: '이 AI로 추천 요청' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: '이 추천 적용' }, { timeout: 5000 }));
  }

  it('prepares again when a resumed draft changes its ranges', async () => {
    twoProjects();
    render(<NewProject onCreated={() => undefined} draftId="P1" />);
    await screen.findByLabelText('작품명 *', undefined, { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: '이전' }));
    const clip = await screen.findByTestId('clip-0');
    expect(within(clip).getByRole('slider', { name: '구간 끝' }).getAttribute('aria-valuenow')).toBe('100');
    slideTo(within(clip).getByRole('slider', { name: '구간 끝' }), 90);
    await new Promise((r) => setTimeout(r, 1000));
    expect(within(screen.getByTestId('clip-0')).getByRole('slider', { name: '구간 끝' }).getAttribute('aria-valuenow')).toBe('90');
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(calls.filter((c) => c.url === '/api/projects/prepare')).toHaveLength(1));
  }, 15000);

  it('clears old AI values when a new preparation brings nothing', async () => {
    twoProjects({ p2Error: 'quota' });
    render(<NewProject onCreated={() => undefined} />);
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    const first = await screen.findByTestId('clip-0');
    slideTo(within(first).getByRole('slider', { name: '구간 시작' }), 10);
    slideTo(within(first).getByRole('slider', { name: '구간 끝' }), 100);
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await applyAiReview();
    expect((screen.getByLabelText('작품명 *') as HTMLInputElement).value).toBe('Inception');
    fireEvent.click(screen.getByRole('button', { name: '이전' }));
    slideTo(within(await screen.findByTestId('clip-0')).getByRole('slider', { name: '구간 끝' }), 80);
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(calls.filter((c) => c.url === '/api/projects/prepare')).toHaveLength(2));
    await screen.findByLabelText('작품명 *');
    expect((screen.getByLabelText('작품명 *') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('줄거리 메모') as HTMLTextAreaElement).value).toBe('');
  }, 15000);

  it('keeps polling after "다시 시도" on a failed preparation', async () => {
    twoProjects({ p1Status: 'error' });
    render(<NewProject onCreated={() => undefined} />);
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    // 다시 시도 버튼은 2단계(구간)에 있다
    await screen.findByLabelText('작품명 *');
    await new Promise((r) => setTimeout(r, 1000));
    fireEvent.click(screen.getByRole('button', { name: '이전' }));
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }, { timeout: 5000 }));
    expect(await screen.findByText(/영상 준비와 대사 인식이 끝났어요/, undefined, { timeout: 6000 })).toBeTruthy();
  }, 15000);
});

describe('final review preview', () => {
  /** 6단계(최종 확인)까지 간다. 미리보기는 이제 여기서만 보여요. */
  async function toReview() {
    let polls = 0;
    handler = ((prev) => (c: Call) => {
      if (c.url === '/api/projects/prepare') return { id: 'P1', status: 'uploaded' };
      if (c.url === '/api/projects/P1') return { project: { id: 'P1', status: ++polls > 1 ? 'setup' : 'transcribing', work: { title: '' }, clips: [{ libraryId: 'L1', start: 10, end: 100 }], costUsd: 0 }, timeline: null, suggestion: null };
      return prev(c);
    })(handler);
    render(<NewProject onCreated={() => undefined} />);
    await pickFile();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    const clip = await screen.findByTestId('clip-0');
    slideTo(within(clip).getByRole('slider', { name: '구간 시작' }), 10);
    slideTo(within(clip).getByRole('slider', { name: '구간 끝' }), 100);
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.change(await screen.findByLabelText('작품명 *'), { target: { value: 'Chaplin Fest' } });
    await waitFor(() => expect((screen.getByRole('button', { name: '다음' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 5000 });
    for (let k = 0; k < 3; k++) fireEvent.click(screen.getByRole('button', { name: '다음' }));
    const heading = await screen.findByRole('heading', { name: '최종 영상 미리보기' });
    return heading.closest('section') as HTMLElement;
  }

  it('shows the chosen clips and cost in the final review', async () => {
    await toReview();
    expect(screen.getByRole('heading', { name: '최종 확인' })).toBeTruthy();
    expect(screen.getByText(/클립 1개/)).toBeTruthy();
    expect(screen.getByText(/10초–1분 30초|10초–1분 40초/)).toBeTruthy();
    expect(screen.getByTestId('cost').textContent).toMatch(/원/);
  }, 15000);

  it('plays the selected clip in the preview', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const player = await toReview();
    fireEvent.click(within(player).getByRole('button', { name: '미리보기 재생' }));
    expect(play).toHaveBeenCalled();
    expect(within(player).getByRole('button', { name: '미리보기 일시정지' })).toBeTruthy();
  }, 15000);

  it('seeks the preview with the in-video bar', async () => {
    const player = await toReview();
    const bar = within(player).getByRole('slider', { name: '미리보기 재생 위치' }) as HTMLInputElement;
    expect(bar.closest('.lm-chrome')?.parentElement?.classList.contains('layout-mock')).toBe(true);
    expect(bar.closest('.lm-video')).toBeNull();
    fireEvent.change(bar, { target: { value: '30' } });
    expect(within(player).getByText(/^0:30 \//)).toBeTruthy();
    fireEvent.click(within(player).getByRole('button', { name: '소리 끄기' }));
    expect(within(player).getByRole('button', { name: '소리 켜기' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(player).getByRole('button', { name: '전체화면' })).toBeTruthy();
  }, 15000);
});
