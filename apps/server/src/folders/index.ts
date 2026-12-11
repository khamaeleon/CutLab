import { readdir, realpath, stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { expand } from '../config';
import { listLibrary } from '../library';
import { getSettings } from '../settings';

export const VIDEO_EXT = ['.mp4', '.mov', '.mkv', '.webm', '.m4v'];
export type LocalFile = { name: string; path: string; folder: string; size: number; mtime: string; imported: boolean };

async function roots(): Promise<Array<{ shown: string; real: string }>> {
  const out: Array<{ shown: string; real: string }> = [];
  for (const f of (await getSettings()).watchFolders) {
    try {
      out.push({ shown: expand(f), real: await realpath(expand(f)) });
    } catch {
      /* 없는 폴더는 건너뜀 */
    }
  }
  return out;
}

/** 지정한 폴더(하위 폴더 제외)의 영상 파일, 최근 순 최대 200개. */
export async function listLocalFiles(): Promise<{ files: LocalFile[]; missing: string[] }> {
  const settings = await getSettings();
  const rs = await roots();
  const missing = settings.watchFolders.filter((f) => !rs.some((r) => r.shown === expand(f)));
  const imported = new Set((await listLibrary()).map((i) => i.localPath).filter(Boolean));
  const files: LocalFile[] = [];
  for (const r of rs) {
    for (const name of await readdir(r.shown).catch(() => [] as string[])) {
      if (name.startsWith('.') || !VIDEO_EXT.includes(extname(name).toLowerCase())) continue;
      const path = join(r.shown, name);
      const st = await stat(path).catch(() => null);
      if (!st?.isFile()) continue;
      files.push({ name, path, folder: r.shown, size: st.size, mtime: st.mtime.toISOString(), imported: imported.has(path) });
    }
  }
  files.sort((a, b) => b.mtime.localeCompare(a.mtime));
  return { files: files.slice(0, 200), missing };
}

/** 경로가 지정한 폴더 바로 안의 영상 파일인지(심볼릭 링크는 실제 경로로) 확인. 아니면 null. */
export async function resolveLocal(path: string): Promise<string | null> {
  if (typeof path !== 'string' || !VIDEO_EXT.includes(extname(path).toLowerCase())) return null;
  let real: string;
  try {
    real = await realpath(path);
  } catch {
    return null;
  }
  for (const r of await roots()) {
    const parent = real.slice(0, real.lastIndexOf(sep));
    if (parent === r.real && (await stat(real)).isFile()) return real;
  }
  return null;
}
