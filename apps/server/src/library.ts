import { copyFile, mkdir, readdir, readFile, rename, rm } from 'node:fs/promises';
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
  /** 내 폴더에서 가져왔다면 원래 경로 */
  localPath?: string;
  /** 라이브러리 폴더 안의 원본 파일 이름 */
  file?: string;
  duration: number;
  width: number;
  height: number;
  status: 'downloading' | 'processing' | 'ready' | 'error';
  progress?: number;
  error?: string;
  attribution?: Attribution;
  /** 퍼블릭 도메인 가져오기 출처(다시 받기용) */
  origin?: { source: 'archive' | 'commons'; id: string };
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
/** 항목이 이미 지워졌으면 아무것도 하지 않고 null을 돌려준다(백그라운드 작업 보호). */
export function updateItem(id: string, patch: Partial<LibraryItem>): Promise<LibraryItem | null> {
  const next = (locks.get(id) ?? Promise.resolve()).then(async () => {
    if (!existsSync(join(libraryDir(id), 'item.json'))) return null;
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

/** updateItem과 같은 잠금 순서로 지운다. 지우는 도중 백그라운드 쓰기가 끼어들면 ENOTEMPTY가 나므로 재시도한다. */
export function deleteItem(id: string): Promise<void> {
  const dir = libraryDir(id);
  const next = (locks.get(id) ?? Promise.resolve()).then(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  locks.set(id, next.catch(() => undefined));
  return next;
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
export async function finalize(id: string, fileName: string): Promise<LibraryItem | null> {
  try {
    await updateItem(id, { status: 'processing', file: fileName, progress: undefined });
    const src = join(libraryDir(id), fileName);
    const meta = await probe(src);
    await updateItem(id, { duration: meta.duration, width: meta.width, height: meta.height });
    await makePreview(id, src);
    return await updateItem(id, { status: 'ready' });
  } catch (e) {
    return updateItem(id, { status: 'error', error: `영상 처리 실패: ${(e as Error).message.split('\n').pop()}` }).catch(() => null);
  }
}

/** 업로드 파일(이미 ffprobe로 읽기 확인된 파일)을 라이브러리에 넣고 미리보기는 뒤에서 만든다. */
export async function addUpload(tmpFile: string, originalName: string, localPath?: string): Promise<LibraryItem> {
  const title = basename(originalName, extname(originalName)) || '내 클립';
  const item = await create('upload', title, 'processing');
  if (localPath) await updateItem(item.id, { localPath });
  const fileName = `source${extname(originalName).toLowerCase() || '.mp4'}`;
  await copyFile(tmpFile, join(libraryDir(item.id), fileName));
  const meta = await probe(join(libraryDir(item.id), fileName));
  const it = (await updateItem(item.id, { file: fileName, duration: meta.duration, width: meta.width, height: meta.height }))!;
  void finalize(item.id, fileName);
  return it;
}

/** 퍼블릭 도메인 가져오기용 빈 항목(downloading). */
export async function createPending(
  kind: 'archive' | 'commons', title: string, attribution: Attribution, origin?: LibraryItem['origin'],
): Promise<LibraryItem> {
  const it = await create(kind, title, 'downloading', attribution);
  return origin ? ((await updateItem(it.id, { origin })) as LibraryItem) : it;
}

/** 서버가 작업 중에 꺼졌던 항목 정리(서버 시작 시): 받던 것은 오류로, 처리 중이던 것은 다시 처리. */
export async function recoverLibrary(): Promise<void> {
  for (const it of await listLibrary()) {
    if (it.status === 'downloading') {
      for (const f of await readdir(libraryDir(it.id))) if (f.startsWith('download.')) await rm(join(libraryDir(it.id), f), { force: true });
      await updateItem(it.id, { status: 'error', error: '가져오기가 중단됐어요. 다시 받기를 눌러 주세요' });
    } else if (it.status === 'processing') {
      if (it.file && existsSync(join(libraryDir(it.id), it.file))) void finalize(it.id, it.file);
      else await updateItem(it.id, { status: 'error', error: '처리가 중단됐어요. 다시 올려 주세요' });
    }
  }
}

export const FILMSTRIP_FRAMES = 20;
const strips = new Map<string, Promise<void>>();
/** 필름스트립 ffmpeg는 동시에 2개까지 */
let stripRunning = 0;
const stripQueue: Array<() => void> = [];
const stripSlot = () =>
  stripRunning < 2 ? (stripRunning++, Promise.resolve()) : new Promise<void>((r) => stripQueue.push(() => (stripRunning++, r())));
/** 구간 자르기 화면용 필름스트립(가로로 20장, 한 장 96x108). 한 번 만들면 재사용. */
export function ensureFilmstrip(id: string): Promise<void> {
  const out = join(libraryDir(id), 'filmstrip.jpg');
  if (existsSync(out)) return Promise.resolve();
  let job = strips.get(id);
  if (!job) {
    job = (async () => {
      const item = await getItem(id);
      if (!item || item.status !== 'ready') throw new Error('영상이 아직 준비되지 않았어요');
      const src = existsSync(join(libraryDir(id), 'preview.mp4')) ? join(libraryDir(id), 'preview.mp4') : join(libraryDir(id), item.file ?? 'source.mp4');
      await stripSlot();
      try {
        // 긴 영화도 빠르게: 전체를 디코딩하지 않고 20개 지점으로 바로 건너뛰어 한 장씩 뽑아 가로로 붙인다
        const tmp = `${out}.tmp.jpg`;
        const step = Math.max(0.1, item.duration) / FILMSTRIP_FRAMES;
        const args = ['-v', 'error', '-y'];
        for (let i = 0; i < FILMSTRIP_FRAMES; i++) args.push('-ss', Math.min(item.duration - 0.05, (i + 0.5) * step).toFixed(3), '-i', src);
        const cells = Array.from({ length: FILMSTRIP_FRAMES }, (_, i) => `[${i}:v]trim=end_frame=1,scale=96:108:force_original_aspect_ratio=increase,crop=96:108,setsar=1[f${i}]`);
        const filter = `${cells.join(';')};${Array.from({ length: FILMSTRIP_FRAMES }, (_, i) => `[f${i}]`).join('')}hstack=inputs=${FILMSTRIP_FRAMES}[out]`;
        await execa('ffmpeg', [...args, '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', '-q:v', '5', tmp]);
        await rename(tmp, out);
      } finally {
        stripRunning--;
        stripQueue.shift()?.();
      }
    })().finally(() => strips.delete(id));
    strips.set(id, job);
  }
  return job;
}
