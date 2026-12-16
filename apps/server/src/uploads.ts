import { randomBytes } from 'node:crypto';
import { mkdir, open, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { loadConfig } from './config';
import { VIDEO_EXT } from './folders';
import { HttpError } from './http-error';
import { forEachUser } from './users';
import { writeJsonAtomic } from './util/fs';

/** 큰 영상을 조각으로 받는다. 조각은 사람 홈의 uploads/ 아래 `<id>.part` + `<id>.json`에 모은다. */
const MAX_SIZE = 4 * 1024 ** 3;
const ID_RE = /^[0-9a-f]{32}$/;

/** ranges: 받은 바이트 구간 [시작, 끝) 목록(겹치면 합쳐 둔다) */
type Meta = { name: string; size: number; createdAt: string; ranges: Array<[number, number]> };

/** 같은 업로드의 메타 갱신이 겹치지 않게 순서대로 처리한다 */
const locks = new Map<string, Promise<unknown>>();
const serial = <T>(id: string, fn: () => Promise<T>): Promise<T> => {
  const run = (locks.get(id) ?? Promise.resolve()).then(fn, fn);
  const tail = run.catch(() => undefined);
  locks.set(id, tail);
  void tail.then(() => { if (locks.get(id) === tail) locks.delete(id); });
  return run;
};

function mergeRange(ranges: Array<[number, number]>, start: number, end: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let cur: [number, number] = [start, end];
  for (const r of [...ranges].sort((a, b) => a[0] - b[0])) {
    if (r[1] < cur[0]) out.push(r);
    else if (r[0] > cur[1]) { out.push(cur); cur = r; }
    else cur = [Math.min(r[0], cur[0]), Math.max(r[1], cur[1])];
  }
  out.push(cur);
  return out.sort((a, b) => a[0] - b[0]);
}

const dir = () => join(loadConfig().home, 'uploads');
const partPath = (id: string) => join(dir(), `${id}.part`);
const metaPath = (id: string) => join(dir(), `${id}.json`);

/** 없는 id나 이상한 id는 모두 404(다른 사람의 것도 내 폴더에 없으니 같은 결과). */
async function readMeta(id: string): Promise<Meta> {
  if (!ID_RE.test(id)) throw new HttpError(404, '업로드를 찾을 수 없어요');
  try {
    return JSON.parse(await readFile(metaPath(id), 'utf8')) as Meta;
  } catch {
    throw new HttpError(404, '업로드를 찾을 수 없어요');
  }
}

export async function startUpload(name: string, size: number): Promise<{ uploadId: string }> {
  if (typeof name !== 'string' || !VIDEO_EXT.includes(extname(name).toLowerCase())) {
    throw new HttpError(400, '영상 파일(mp4, mov, mkv, webm, m4v)만 올릴 수 있어요');
  }
  if (!Number.isInteger(size) || size < 1 || size > MAX_SIZE) {
    throw new HttpError(400, '파일 크기는 1 B부터 4 GB까지만 올릴 수 있어요');
  }
  await mkdir(dir(), { recursive: true });
  const uploadId = randomBytes(16).toString('hex');
  // 메타를 먼저 쓴다: 정리 작업이 메타 없는 .part를 오래된 것으로 오해하지 않게
  await writeJsonAtomic(metaPath(uploadId), { name, size, createdAt: new Date().toISOString(), ranges: [] } satisfies Meta);
  await writeFile(partPath(uploadId), '');
  return { uploadId };
}

export async function writeChunk(uploadId: string, offset: number, data: Buffer): Promise<{ received: number }> {
  const meta = await readMeta(uploadId);
  if (!Number.isInteger(offset) || offset < 0) throw new HttpError(400, '조각 위치가 잘못됐어요');
  if (offset + data.length > meta.size) throw new HttpError(400, '조각이 파일 크기를 벗어났어요');
  let fh;
  try {
    fh = await open(partPath(uploadId), 'r+');
  } catch {
    throw new HttpError(404, '업로드를 찾을 수 없어요');
  }
  try {
    await fh.write(data, 0, data.length, offset);
  } finally {
    await fh.close();
  }
  return serial(uploadId, async () => {
    const m = await readMeta(uploadId);
    if (data.length) m.ranges = mergeRange(m.ranges ?? [], offset, offset + data.length);
    await writeJsonAtomic(metaPath(uploadId), m);
    // 파일 크기 = 지금까지 쓰인 가장 먼 끝 위치. 같은 조각을 다시 보내도 값이 변하지 않는다.
    return { received: (await stat(partPath(uploadId))).size };
  });
}

/** 다 모였는지 확인하고 파일 경로를 돌려준다. 라이브러리에 넣은 뒤 `discardUpload`로 정리한다. */
export async function finishUpload(uploadId: string): Promise<{ path: string; name: string }> {
  const meta = await readMeta(uploadId);
  const covered = (meta.ranges ?? []).length === 1 && meta.ranges[0][0] === 0 && meta.ranges[0][1] === meta.size;
  if (!covered) {
    throw new HttpError(400, '업로드가 끝나지 않았어요. 다시 올려 주세요');
  }
  return { path: partPath(uploadId), name: meta.name };
}

export async function discardUpload(uploadId: string): Promise<void> {
  if (!ID_RE.test(uploadId)) return;
  await rm(partPath(uploadId), { force: true });
  await rm(metaPath(uploadId), { force: true });
}

/** 오래 방치된 조각을 모든 사람 폴더에서 지운다. */
export async function cleanupStaleUploads(maxAgeMs = 24 * 3600_000): Promise<void> {
  await forEachUser(async () => {
    let files: string[];
    try { files = await readdir(dir()); } catch { return; }
    for (const f of files) {
      const id = f.replace(/\.(part|json)$/, '');
      if (!ID_RE.test(id)) continue;
      // 마지막 활동 = .part와 메타 중 더 최근에 바뀐 시각
      const mtime = async (p: string) => { try { return (await stat(p)).mtimeMs; } catch { return 0; } };
      const last = Math.max(await mtime(partPath(id)), await mtime(metaPath(id)));
      if (!(Date.now() - last < maxAgeMs)) await discardUpload(id);
    }
  }, () => { /* 한 사람 폴더 오류는 무시하고 계속 */ });
}
