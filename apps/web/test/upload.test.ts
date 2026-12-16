import { expect, it, vi } from 'vitest';
import { CHUNK_SIZE, uploadInChunks } from '../src/upload';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

it('조각 크기는 50 MB', () => { expect(CHUNK_SIZE).toBe(50 * 1024 * 1024); });
it('3조각을 offset 순서로 올리고, 실패한 조각은 다시 보내고, 진행률이 1로 끝난다', async () => {
  const file = new File([new Uint8Array(25)], 'a.mp4');
  const puts: number[] = [];
  let failedOnce = false;
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/uploads') return json({ uploadId: 'abc' });
    if (url.endsWith('/complete')) return json({ id: 'lib1' }, 201);
    const offset = Number(new URL(url, 'http://x').searchParams.get('offset'));
    puts.push(offset);
    if (offset === 10 && !failedOnce) { failedOnce = true; return json({ message: 'boom' }, 500); }
    return json({ received: offset + 10 });
  }) as unknown as typeof fetch;
  const progress: number[] = [];
  const item = await uploadInChunks(file, (r) => progress.push(r), fetchImpl, 10, [0, 0]);
  expect(item).toEqual({ id: 'lib1' });
  expect(puts).toEqual([0, 10, 10, 20]);
  expect(progress.at(-1)).toBe(1);
});
it('세 번 모두 실패하면 오류를 던진다', async () => {
  const file = new File([new Uint8Array(5)], 'a.mp4');
  const fetchImpl = vi.fn(async (url: string) => (url === '/api/uploads' ? json({ uploadId: 'abc' }) : json({ message: '실패' }, 500))) as unknown as typeof fetch;
  await expect(uploadInChunks(file, undefined, fetchImpl, 10, [0, 0])).rejects.toThrow('실패');
});
it('4xx는 다시 시도하지 않고 429는 시도한다', async () => {
  const file = new File([new Uint8Array(5)], 'a.mp4');
  const puts = { n: 0 };
  const f400 = vi.fn(async (url: string) => { if (url === '/api/uploads') return json({ uploadId: 'abc' }); puts.n++; return json({ message: '잘못' }, 400); }) as unknown as typeof fetch;
  await expect(uploadInChunks(file, undefined, f400, 10, [0, 0])).rejects.toThrow('잘못');
  expect(puts.n).toBe(1);
  let hit = 0;
  const f429 = vi.fn(async (url: string) => {
    if (url === '/api/uploads') return json({ uploadId: 'abc' });
    if (url.endsWith('/complete')) return json({ id: 'L' }, 201);
    return hit++ === 0 ? json({ message: 'slow' }, 429) : json({ received: 5 });
  }) as unknown as typeof fetch;
  await expect(uploadInChunks(file, undefined, f429, 10, [0, 0])).resolves.toEqual({ id: 'L' });
});
it('마지막 조각 뒤 complete 동안 processing 단계를 알린다', async () => {
  const file = new File([new Uint8Array(5)], 'a.mp4');
  const stages: string[] = [];
  const f = vi.fn(async (url: string) => url === '/api/uploads' ? json({ uploadId: 'a' }) : url.endsWith('/complete') ? json({ id: 'L' }, 201) : json({ received: 5 })) as unknown as typeof fetch;
  await uploadInChunks(file, undefined, f, 10, [0], (s) => stages.push(s));
  expect(stages).toEqual(['uploading', 'processing']);
});
