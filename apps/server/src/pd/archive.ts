import { isAllowedLicense, licenseLabel } from './licenses';

export type PdResult = {
  source: 'archive' | 'commons';
  id: string;
  title: string;
  year?: string;
  creator?: string;
  license: string;
  licenseUrl?: string;
  thumb?: string;
  duration?: number;
  sourceUrl: string;
};

const str = (v: unknown) => (Array.isArray(v) ? String(v[0] ?? '') : v == null ? '' : String(v));
const year = (v: unknown) => /(\d{4})/.exec(str(v))?.[1];

export async function searchArchive(q: string, fetchImpl: typeof fetch = fetch): Promise<PdResult[]> {
  const params = new URLSearchParams({ q: `(${q}) AND mediatype:movies AND licenseurl:*`, rows: '40', output: 'json' });
  for (const f of ['identifier', 'title', 'year', 'date', 'creator', 'licenseurl', 'downloads']) params.append('fl[]', f);
  params.append('sort[]', 'downloads desc');
  const res = await fetchImpl(`https://archive.org/advancedsearch.php?${params}`);
  if (!res.ok) throw new Error(`인터넷 아카이브 검색 실패 (${res.status})`);
  const docs: any[] = (await res.json()).response?.docs ?? [];
  return docs
    .filter((d) => isAllowedLicense(str(d.licenseurl)))
    .slice(0, 20)
    .map((d) => ({
      source: 'archive' as const,
      id: str(d.identifier),
      title: str(d.title) || str(d.identifier),
      year: year(d.year ?? d.date),
      creator: str(d.creator) || undefined,
      license: licenseLabel(str(d.licenseurl)),
      licenseUrl: str(d.licenseurl),
      thumb: `https://archive.org/services/img/${encodeURIComponent(str(d.identifier))}`,
      sourceUrl: `https://archive.org/details/${str(d.identifier)}`,
    }));
}

export type ArchiveFile = { name: string; format?: string; height?: string; size?: string; length?: string };

/** 720p 이하 H.264/MPEG4 중 가장 큰 파일. 없으면 가장 작은 영상 파일. */
export function pickArchiveFile(files: ArchiveFile[]): ArchiveFile | undefined {
  const video = files.filter((f) => /\.(mp4|m4v|ogv|webm|mpeg|mpg|avi|mov|mkv)$/i.test(f.name));
  const good = video
    .filter((f) => /h\.?264|mpeg4/i.test(f.format ?? '') && Number(f.height ?? 0) <= 720)
    .sort((a, b) => Number(b.height ?? 0) - Number(a.height ?? 0) || Number(b.size ?? 0) - Number(a.size ?? 0));
  if (good.length) return good[0];
  return video.sort((a, b) => Number(a.size ?? 0) - Number(b.size ?? 0))[0];
}

export async function archiveItem(id: string, fetchImpl: typeof fetch = fetch) {
  const res = await fetchImpl(`https://archive.org/metadata/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`인터넷 아카이브 정보 조회 실패 (${res.status})`);
  const j: any = await res.json();
  const m = j.metadata ?? {};
  return {
    title: str(m.title) || id,
    creator: str(m.creator) || undefined,
    year: year(m.year ?? m.date),
    licenseUrl: str(m.licenseurl),
    files: (j.files ?? []) as ArchiveFile[],
  };
}
