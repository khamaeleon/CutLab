import type { LibraryItem } from './api';

/** Cloudflare 무료 요청당 100 MB 제한 아래로 맞춘 조각 크기 */
export const CHUNK_SIZE = 50 * 1024 * 1024;
/** 조각이 실패했을 때 다시 보내기 전에 기다리는 시간(최대 3번 시도) */
const RETRY_DELAYS_MS = [1000, 3000];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function asJson<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { message?: string }).message ?? `요청 실패 (${res.status})`);
  return body as T;
}

/** 파일을 조각으로 나눠 올리고 라이브러리 항목을 돌려준다. */
export async function uploadInChunks(
  file: File,
  onProgress?: (ratio: number) => void,
  fetchImpl: typeof fetch = fetch,
  chunkSize = CHUNK_SIZE,
  retryDelays = RETRY_DELAYS_MS,
): Promise<LibraryItem> {
  const { uploadId } = await asJson<{ uploadId: string }>(await fetchImpl('/api/uploads', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: file.name, size: file.size }),
  }));
  onProgress?.(0);
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const blob = file.slice(offset, Math.min(offset + chunkSize, file.size));
    for (let attempt = 0; ; attempt++) {
      try {
        await asJson(await fetchImpl(`/api/uploads/${uploadId}?offset=${offset}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/octet-stream' },
          body: blob,
        }));
        break;
      } catch (e) {
        if (attempt >= retryDelays.length) throw e;
        await sleep(retryDelays[attempt]);
      }
    }
    onProgress?.(Math.min(offset + blob.size, file.size) / file.size);
  }
  return asJson<LibraryItem>(await fetchImpl(`/api/uploads/${uploadId}/complete`, { method: 'POST' }));
}
