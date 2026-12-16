import { expect, it, vi } from 'vitest';
import { uploadInChunks } from '../src/upload';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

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
