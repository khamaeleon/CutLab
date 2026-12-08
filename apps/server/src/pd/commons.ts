import type { PdResult } from './archive';
import { isAllowedLicense, licenseLabel } from './licenses';

const API = 'https://commons.wikimedia.org/w/api.php';
const stripHtml = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

export type CommonsFile = PdResult & { downloadUrl: string };

function mapPage(p: any): CommonsFile | null {
  const ii = p.imageinfo?.[0];
  if (!ii) return null;
  const ext = ii.extmetadata ?? {};
  const v = (k: string) => (ext[k]?.value == null ? '' : String(ext[k].value));
  const license = v('LicenseShortName');
  if (!isAllowedLicense(license) && !isAllowedLicense(v('LicenseUrl'))) return null;
  return {
    source: 'commons',
    id: p.title,
    title: stripHtml(v('ObjectName')) || String(p.title).replace(/^File:/, '').replace(/\.[^.]+$/, ''),
    creator: stripHtml(v('Artist')) || undefined,
    year: /(\d{4})/.exec(v('DateTimeOriginal'))?.[1],
    license: licenseLabel(license || v('LicenseUrl')),
    licenseUrl: v('LicenseUrl') || undefined,
    duration: ii.duration ? Number(ii.duration) : undefined,
    thumb: ii.thumburl,
    sourceUrl: ii.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`,
    downloadUrl: ii.url,
  };
}

const IIPROP = {
  prop: 'imageinfo',
  iiprop: 'url|size|mime|extmetadata',
  iiurlwidth: '320',
  iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|DateTimeOriginal|ObjectName',
};

export async function searchCommons(q: string, fetchImpl: typeof fetch = fetch): Promise<CommonsFile[]> {
  const params = new URLSearchParams({
    origin: '*', format: 'json', action: 'query', generator: 'search', gsrnamespace: '6',
    gsrsearch: `${q} filetype:video`, gsrlimit: '30', ...IIPROP,
  });
  const res = await fetchImpl(`${API}?${params}`);
  if (!res.ok) throw new Error(`위키미디어 검색 실패 (${res.status})`);
  const pages = Object.values((await res.json()).query?.pages ?? {});
  return pages.map(mapPage).filter((x): x is CommonsFile => x !== null).slice(0, 20);
}

export async function commonsFile(title: string, fetchImpl: typeof fetch = fetch): Promise<CommonsFile | null> {
  const params = new URLSearchParams({ origin: '*', format: 'json', action: 'query', titles: title, ...IIPROP });
  const res = await fetchImpl(`${API}?${params}`);
  if (!res.ok) throw new Error(`위키미디어 정보 조회 실패 (${res.status})`);
  const page = Object.values((await res.json()).query?.pages ?? {})[0];
  return page ? mapPage(page) : null;
}
