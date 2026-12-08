import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execa } from 'execa';
import * as library from '../library';
import { archiveItem, pickArchiveFile } from './archive';
import { commonsFile } from './commons';
import { isAllowedLicense, licenseLabel } from './licenses';

type Deps = { fetch?: typeof fetch };

async function download(id: string, url: string, file: string, fetchImpl: typeof fetch) {
  const res = await fetchImpl(url);
  if (!res.ok || !res.body) throw new Error(`다운로드 실패 (${res.status})`);
  const total = Number(res.headers.get('content-length') ?? 0);
  let got = 0;
  let last = 0;
  const body = Readable.fromWeb(res.body as any);
  body.on('data', (chunk: Buffer) => {
    got += chunk.length;
    const p = total ? Math.floor((got / total) * 100) : 0;
    if (p - last >= 2) {
      last = p;
      void library.updateItem(id, { progress: p });
    }
  });
  await pipeline(body, createWriteStream(file));
}

/** 받은 파일이 mp4(H.264)가 아니면 mp4로 바꾼다. 결과 파일 이름을 돌려준다. */
async function normalize(dir: string, name: string): Promise<string> {
  if (/\.mp4$/i.test(name)) return name;
  await execa('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, name), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', join(dir, 'source.mp4')]);
  await rm(join(dir, name), { force: true });
  return 'source.mp4';
}

/** 퍼블릭 도메인 영화를 라이브러리로 가져온다. 다운로드는 백그라운드에서 진행된다. */
export async function startImport(source: 'archive' | 'commons', id: string, deps: Deps = {}): Promise<library.LibraryItem> {
  const f = deps.fetch ?? fetch;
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
    item = await library.createPending('archive', meta.title, {
      title: meta.title, creator: meta.creator, year: meta.year, license: licenseLabel(meta.licenseUrl), licenseUrl: meta.licenseUrl,
      sourceUrl: `https://archive.org/details/${id}`, sourceName: 'Internet Archive',
    });
  } else {
    const c = await commonsFile(id, f);
    if (!c) throw new Error('수익 창출에 쓸 수 있는 라이선스가 아니거나 파일을 찾을 수 없어요');
    url = c.downloadUrl;
    ext = extname(new URL(url).pathname).toLowerCase() || '.webm';
    item = await library.createPending('commons', c.title, {
      title: c.title, creator: c.creator, year: c.year, license: c.license, licenseUrl: c.licenseUrl,
      sourceUrl: c.sourceUrl, sourceName: 'Wikimedia Commons',
    });
  }
  const dir = library.libraryDir(item.id);
  void (async () => {
    try {
      const raw = `download${ext}`;
      await download(item.id, url, join(dir, raw), f);
      await library.updateItem(item.id, { status: 'processing', progress: 100 });
      await library.finalize(item.id, await normalize(dir, raw));
    } catch (e) {
      await library.updateItem(item.id, { status: 'error', error: `가져오기 실패: ${(e as Error).message}` });
    }
  })();
  return item;
}
