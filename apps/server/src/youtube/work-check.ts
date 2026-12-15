import { NO_API_KEY, apiKey, decode } from './search';

export type WorkShort = { videoId: string; title: string; channel: string; views: number; publishedAt: string; url: string };

export type WorkCheck = {
  query: string;
  count: number;
  /** 가장 많이 본 숏츠 조회수(작품 수요의 고점) */
  topViews: number;
  medianViews: number;
  /** 1년 넘게 지금도 볼 수 있는 숏츠 수 */
  oldCount: number;
  oldest?: string;
  demand: 'high' | 'mid' | 'low' | 'unknown';
  longevity: 'good' | 'some' | 'none' | 'unknown';
  notes: string[];
  top: WorkShort[];
};

const YEAR_MS = 365 * 24 * 3600 * 1000;
const fmtViews = (n: number) => (n >= 10000 ? `${Math.round(n / 1000) / 10}만` : n.toLocaleString('ko-KR'));

/** 검색된 숏츠 목록으로 작품의 수요(조회수 고점)와 같은 작품 숏츠가 오래 남아 있는지를 요약한다. */
export function summarizeWork(query: string, items: WorkShort[], now: Date): WorkCheck {
  const views = items.map((x) => x.views).sort((a, b) => a - b);
  const topViews = views.at(-1) ?? 0;
  const medianViews = views.length ? views[Math.floor(views.length / 2)] : 0;
  const old = items.filter((x) => now.getTime() - Date.parse(x.publishedAt) > YEAR_MS);
  const oldest = items.map((x) => x.publishedAt).filter(Boolean).sort()[0];
  const demand = !items.length ? 'unknown' : topViews >= 1_000_000 ? 'high' : topViews >= 100_000 ? 'mid' : 'low';
  const longevity = !items.length ? 'unknown' : old.length >= 3 ? 'good' : old.length >= 1 ? 'some' : 'none';
  const notes: string[] = [];
  if (demand === 'high') notes.push(`수요가 높아요. 같은 작품 숏츠 최고 조회수 ${fmtViews(topViews)}회.`);
  if (demand === 'mid') notes.push(`수요는 보통이에요. 최고 조회수 ${fmtViews(topViews)}회.`);
  if (demand === 'low') notes.push(`수요가 낮아요. 최고 조회수 ${fmtViews(topViews)}회라 조회수 고점이 낮을 수 있어요.`);
  if (longevity === 'good') notes.push(`1년 넘게 남아 있는 숏츠가 ${old.length}개 있어요.`);
  if (longevity === 'some') notes.push(`1년 넘게 남아 있는 숏츠가 ${old.length}개뿐이에요. 배급사 정책을 한 번 더 확인해 보세요.`);
  if (longevity === 'none') notes.push('1년 넘게 남아 있는 숏츠가 없어요. 신작이거나, 배급사가 빠르게 내리는 작품일 수 있어요.');
  if (!items.length) notes.push('같은 작품 숏츠를 찾지 못했어요. 작품명을 바꿔 검색해 보세요.');
  return {
    query, count: items.length, topViews, medianViews, oldCount: old.length, ...(oldest && { oldest }),
    demand, longevity, notes, top: [...items].sort((a, b) => b.views - a.views).slice(0, 5),
  };
}

/** YouTube Data API로 작품 숏츠를 조회수순으로 찾아 요약한다. 영상은 받지 않는다. 할당량 약 101. */
export async function checkWork(title: string, fetchImpl: typeof fetch, now = new Date()): Promise<WorkCheck> {
  const key = apiKey();
  if (!key) throw new Error(NO_API_KEY);
  const q = `${title} #shorts`;
  const sp = new URLSearchParams({ part: 'snippet', q, type: 'video', videoDuration: 'short', order: 'viewCount', maxResults: '25', regionCode: 'KR', relevanceLanguage: 'ko', key });
  const res = await fetchImpl(`https://www.googleapis.com/youtube/v3/search?${sp}`);
  const j = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(`유튜브 검색 실패: ${j?.error?.message ?? res.status}`);
  const found = (j.items ?? []).filter((x: any) => x.id?.videoId);
  let stats = new Map<string, any>();
  if (found.length) {
    const vr = await fetchImpl(`https://www.googleapis.com/youtube/v3/videos?${new URLSearchParams({ part: 'statistics', id: found.map((x: any) => x.id.videoId).join(','), key })}`);
    const vj = (await vr.json().catch(() => ({}))) as any;
    stats = new Map((vj.items ?? []).map((v: any) => [v.id, v]));
  }
  const items: WorkShort[] = found.map((x: any) => ({
    videoId: x.id.videoId,
    title: decode(String(x.snippet?.title ?? '')),
    channel: decode(String(x.snippet?.channelTitle ?? '')),
    views: Number(stats.get(x.id.videoId)?.statistics?.viewCount ?? 0),
    publishedAt: String(x.snippet?.publishedAt ?? ''),
    url: `https://youtube.com/shorts/${x.id.videoId}`,
  }));
  return summarizeWork(title, items, now);
}
