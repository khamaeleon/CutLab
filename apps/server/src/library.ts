import { copyFile, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execa } from 'execa';
import { loadConfig } from './config';
import { writeJsonAtomic } from './util/fs';
import { probe } from './media/probe';

export type Attribution = {
  title: string;
  creator?: string;
  year?: string;
  license: string;
  licenseUrl?: string;
  sourceUrl: string;
  sourceName: string;
};

export type LibraryItem = {
  id: string;
  createdAt: string;
  kind: 'upload' | 'archive' | 'commons';
  title: string;
  /** 라이브러리 폴더 안의 원본 파일 이름 */
  file?: string;
  duration: number;
  width: number;
  height: number;
  status: 'downloading' | 'processing' | 'ready' | 'error';
  progress?: number;
  error?: string;
  attribution?: Attribution;
};

const root = () => join(loadConfig().home, 'library');
export const libraryDir = (id: string) => {
  if (!/^[\w-]+$/.test(id)) throw new Error('잘못된 라이브러리 id');
  return join(root(), id);
};

const newId = () => `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;

const locks = new Map<string, Promise<unknown>>();
async function write(item: LibraryItem) {
  await writeJsonAtomic(join(libraryDir(item.id), 'item.json'), item);
}
export async function getItem(id: string): Promise<LibraryItem> {
  return JSON.parse(await readFile(join(libraryDir(id), 'item.json'), 'utf8'));
}
export function updateItem(id: string, patch: Partial<LibraryItem>): Promise<LibraryItem> {
  const next = (locks.get(id) ?? Promise.resolve()).then(async () => {
    const it = { ...(await getItem(id)), ...patch };
    await write(it);
    return it;
  });
  locks.set(id, next.catch(() => undefined));
  return next;
}

export async function listLibrary(): Promise<LibraryItem[]> {
  if (!existsSync(root())) return [];
  const ids = (await readdir(root())).filter((id) => existsSync(join(root(), id, 'item.json')));
  const all = await Promise.all(ids.map(getItem));
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteItem(id: string): Promise<void> {
  await rm(libraryDir(id), { recursive: true, force: true });
}

async function create(kind: LibraryItem['kind'], title: string, status: LibraryItem['status'], attribution?: Attribution) {
  const item: LibraryItem = {
    id: newId(), createdAt: new Date().toISOString(), kind, title, duration: 0, width: 0, height: 0, status, attribution,
  };
  await mkdir(libraryDir(item.id), { recursive: true });
  await write(item);
  return item;
}

/** 브라우저에서 재생·구간 지정용 미리보기(최대 1280 폭 H.264). */
async function makePreview(id: string, src: string) {
  await execa('ffmpeg', [
    '-v', 'error', '-y', '-i', src,
    '-vf', "scale='min(1280,iw)':-2,fps=30", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', join(libraryDir(id), 'preview.mp4'),
  ]);
}

/** 원본 파일이 자리에 있는 항목을 마무리: 길이 측정 → 미리보기 → ready. 실패하면 error. */
export async function finalize(id: string, fileName: string): Promise<LibraryItem> {
  try {
    await updateItem(id, { status: 'processing', file: fileName, progress: undefined });
    const src = join(libraryDir(id), fileName);
    const meta = await probe(src);
    await updateItem(id, { duration: meta.duration, width: meta.width, height: meta.height });
    await makePreview(id, src);
    return await updateItem(id, { status: 'ready' });
  } catch (e) {
    return updateItem(id, { status: 'error', error: `영상 처리 실패: ${(e as Error).message.split('\n').pop()}` });
  }
}

/** 업로드 파일(이미 ffprobe로 읽기 확인된 파일)을 라이브러리에 넣고 미리보기는 뒤에서 만든다. */
export async function addUpload(tmpFile: string, originalName: string): Promise<LibraryItem> {
  const title = basename(originalName, extname(originalName)) || '내 클립';
  const item = await create('upload', title, 'processing');
  const fileName = `source${extname(originalName).toLowerCase() || '.mp4'}`;
  await copyFile(tmpFile, join(libraryDir(item.id), fileName));
  const meta = await probe(join(libraryDir(item.id), fileName));
  const it = await updateItem(item.id, { file: fileName, duration: meta.duration, width: meta.width, height: meta.height });
  void finalize(item.id, fileName);
  return it;
}

/** 퍼블릭 도메인 가져오기용 빈 항목(downloading). */
export function createPending(kind: 'archive' | 'commons', title: string, attribution: Attribution): Promise<LibraryItem> {
  return create(kind, title, 'downloading', attribution);
}
