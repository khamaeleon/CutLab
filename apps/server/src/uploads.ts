import { randomBytes } from 'node:crypto';
import { mkdir, open, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { loadConfig } from './config';
import { VIDEO_EXT } from './folders';
import { HttpError } from './http-error';
import { forEachUser } from './users';

/** 큰 영상을 조각으로 받는다. 조각은 사람 홈의 uploads/ 아래 `<id>.part` + `<id>.json`에 모은다. */
const MAX_SIZE = 4 * 1024 ** 3;
const ID_RE = /^[0-9a-f]{32}$/;

type Meta = { name: string; size: number; createdAt: string };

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
  await writeFile(partPath(uploadId), '');
  await writeFile(metaPath(uploadId), JSON.stringify({ name, size, createdAt: new Date().toISOString() } satisfies Meta));
  return { uploadId };
}

export async function writeChunk(uploadId: string, offset: number, data: Buffer): Promise<{ received: number }> {
  const meta = await readMeta(uploadId);
  if (!Number.isInteger(offset) || offset < 0 || offset + data.length > meta.size) {
    throw new HttpError(400, '조각이 파일 크기를 벗어났어요');
  }
  const fh = await open(partPath(uploadId), 'r+');
  try {
    await fh.write(data, 0, data.length, offset);
  } finally {
    await fh.close();
  }
  // 파일 크기 = 지금까지 쓰인 가장 먼 끝 위치. 같은 조각을 다시 보내도 값이 변하지 않는다.
  return { received: (await stat(partPath(uploadId))).size };
}

/** 다 모였는지 확인하고 파일 경로를 돌려준다. 라이브러리에 넣은 뒤 `discardUpload`로 정리한다. */
export async function finishUpload(uploadId: string): Promise<{ path: string; name: string }> {
  const meta = await readMeta(uploadId);
  if ((await stat(partPath(uploadId))).size !== meta.size) {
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
      let createdAt = 0;
      try { createdAt = Date.parse((JSON.parse(await readFile(metaPath(id), 'utf8')) as Meta).createdAt); } catch { /* 메타가 없으면 오래된 것으로 본다 */ }
      if (!(Date.now() - createdAt < maxAgeMs)) await discardUpload(id);
    }
  }, () => { /* 한 사람 폴더 오류는 무시하고 계속 */ });
}
