import { createWriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execa } from 'execa';
import * as library from '../library';
import { archiveItem, pickArchiveFile } from './archive';
import { commonsFile } from './commons';
import { isAllowedLicense, licenseLabel } from './licenses';

type Deps = { fetch?: typeof fetch; stallMs?: number };

/** 진행 중인 다운로드(항목 id → 중단 신호). 항목을 지우면 다운로드를 멈춘다. */
const running = new Map<string, AbortController>();
export function abortImport(itemId: string): void {
  running.get(itemId)?.abort(new Error('항목이 삭제되어 중단했어요'));
  running.delete(itemId);
}

class StallError extends Error {}

async function download(id: string, url: string, file: string, fetchImpl: typeof fetch, ctrl: AbortController, stallMs: number) {
  let timer: NodeJS.Timeout | undefined;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => ctrl.abort(new StallError(`다운로드 응답이 없어 중단했어요 (${Math.round(stallMs / 1000)}초)`)), stallMs);
  };
  arm();
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal });
    if (!res.ok || !res.body) throw new Error(`다운로드 실패 (${res.status})`);
    const total = Number(res.headers.get('content-length') ?? 0);
    let got = 0;
    let last = 0;
    const body = Readable.fromWeb(res.body as any, { signal: ctrl.signal } as any);
    body.on('data', (chunk: Buffer) => {
      arm();
      got += chunk.length;
      const p = total ? Math.floor((got / total) * 100) : 0;
      if (p - last >= 2) {
        last = p;
        library.updateItem(id, { progress: p }).catch(() => undefined);
      }
    });
    await pipeline(body, createWriteStream(file), { signal: ctrl.signal });
  } catch (e) {
    const reason = ctrl.signal.reason;
    throw reason instanceof Error ? reason : e;
  } finally {
    clearTimeout(timer);
  }
}

/** 받은 파일이 mp4가 아니면 mp4로 바꾼다(임시 파일에 쓴 뒤 이름 변경). 결과 파일 이름을 돌려준다. */
async function normalize(dir: string, name: string): Promise<string> {
  if (/\.mp4$/i.test(name)) {
    await rename(join(dir, name), join(dir, 'source.mp4'));
    return 'source.mp4';
  }
  const tmp = join(dir, 'source.tmp.mp4');
  await execa('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, name), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', tmp]);
  await rename(tmp, join(dir, 'source.mp4'));
  await rm(join(dir, name), { force: true });
  return 'source.mp4';
}

/** 퍼블릭 도메인 영화를 라이브러리로 가져온다. 다운로드는 백그라운드에서 진행된다. */
export async function startImport(source: 'archive' | 'commons', id: string, deps: Deps = {}): Promise<library.LibraryItem> {
  const f = deps.fetch ?? fetch;
  const stallMs = deps.stallMs ?? 60_000;
  let url: string;
  let ext: string;
  let item: library.LibraryItem;
  if (source === 'archive') {
    const meta = await archiveItem(id, f);
    if (!isAllowedLicense(meta.licenseUrl)) throw new Error('수익 창출에 쓸 수 있는 라이선스가 아니에요 (퍼블릭 도메인·CC0·CC BY·CC BY-SA만 가능)');
    const file = pickArchiveFile(meta.files);
    if (!file) throw new Error('받을 수 있는 영상 파일이 없어요');
    url = `https://archive.org/download/${encodeURIComponent(id)}/${file.name.split('/').map(encodeURIComponent).join('/')}`;
    ext = extname(file.name).toLowerCase() || '.mp4';
    item = await library.createPending(
      'archive',
      meta.title,
      {
        title: meta.title, creator: meta.creator, year: meta.year, license: licenseLabel(meta.licenseUrl), licenseUrl: meta.licenseUrl,
        sourceUrl: `https://archive.org/details/${id}`, sourceName: 'Internet Archive',
      },
      { source, id },
    );
  } else {
    const c = await commonsFile(id, f);
    if (!c) throw new Error('수익 창출에 쓸 수 있는 라이선스가 아니거나 파일을 찾을 수 없어요');
    url = c.downloadUrl;
    ext = extname(new URL(url).pathname).toLowerCase() || '.webm';
    item = await library.createPending(
      'commons',
      c.title,
      { title: c.title, creator: c.creator, year: c.year, license: c.license, licenseUrl: c.licenseUrl, sourceUrl: c.sourceUrl, sourceName: 'Wikimedia Commons' },
      { source, id },
    );
  }
  const dir = library.libraryDir(item.id);
  const ctrl = new AbortController();
  running.set(item.id, ctrl);
  void (async () => {
    const raw = `download${ext}`;
    try {
      await download(item.id, url, join(dir, raw), f, ctrl, stallMs);
      if (ctrl.signal.aborted) return;
      await library.updateItem(item.id, { status: 'processing', progress: 100 });
      await library.finalize(item.id, await normalize(dir, raw));
    } catch (e) {
      await rm(join(dir, raw), { force: true }).catch(() => undefined);
      await library.updateItem(item.id, { status: 'error', error: `가져오기 실패: ${(e as Error).message}` }).catch(() => undefined);
    } finally {
      running.delete(item.id);
    }
  })();
  return item;
}

/** 실패한 가져오기를 처음부터 다시 받는다(기존 항목은 지운다). */
export async function reimport(itemId: string, deps: Deps = {}): Promise<library.LibraryItem> {
  const it = await library.getItem(itemId);
  if (!it.origin) throw new Error('다시 받을 수 있는 항목이 아니에요');
  abortImport(itemId);
  const next = await startImport(it.origin.source, it.origin.id, deps);
  await library.deleteItem(itemId);
  return next;
}
