import type { Reference } from '../store';

export const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const isoSec = (d: string) => {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d ?? '');
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
};

/** .env 이름은 YT_API_KEY 또는 YOUTUBE_API_KEY 둘 다 받는다. */
export const apiKey = () => process.env.YT_API_KEY || process.env.YOUTUBE_API_KEY || '';

export const NO_API_KEY = '참고 숏츠 검색에는 .env의 YOUTUBE_API_KEY(또는 YT_API_KEY)가 필요해요. README의 “YouTube 연결”에서 API 키 만드는 법을 확인해 주세요';

export const SEARCH_ORDERS = ['relevance', 'viewCount', 'date'] as const;
export type SearchOrder = (typeof SEARCH_ORDERS)[number];
const num = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v));

/** YouTube Data API로 숏츠(4분 미만)를 검색한다. 영상은 받지 않고 정보만(조회수·좋아요·댓글·구독자 수). 할당량 약 102. */
export async function searchShorts(q: string, fetchImpl: typeof fetch, order: SearchOrder = 'relevance'): Promise<Reference[]> {
  const key = apiKey();
  if (!key) throw new Error(NO_API_KEY);
  const sp = new URLSearchParams({ part: 'snippet', q: `${q} #shorts`, type: 'video', videoDuration: 'short', order, maxResults: '12', regionCode: 'KR', relevanceLanguage: 'ko', key });
  const res = await fetchImpl(`https://www.googleapis.com/youtube/v3/search?${sp}`);
  const j = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(`유튜브 검색 실패: ${j?.error?.message ?? res.status}`);
  const items = (j.items ?? []).filter((x: any) => x.id?.videoId);
  if (!items.length) return [];
  const ids = items.map((x: any) => x.id.videoId).join(',');
  const vr = await fetchImpl(`https://www.googleapis.com/youtube/v3/videos?${new URLSearchParams({ part: 'statistics,contentDetails', id: ids, key })}`);
  const vj = (await vr.json().catch(() => ({}))) as any;
  const stats = new Map<string, any>((vj.items ?? []).map((v: any) => [v.id, v]));
  const channelIds = [...new Set(items.map((x: any) => x.snippet?.channelId).filter(Boolean))] as string[];
  const subs = new Map<string, number>();
  if (channelIds.length) {
    const cr = await fetchImpl(`https://www.googleapis.com/youtube/v3/channels?${new URLSearchParams({ part: 'statistics', id: channelIds.join(','), key })}`);
    const cj = (await cr.json().catch(() => ({}))) as any;
    for (const c of cj.items ?? []) if (!c.statistics?.hiddenSubscriberCount && c.statistics?.subscriberCount !== undefined) subs.set(c.id, Number(c.statistics.subscriberCount));
  }
  return items.map((x: any) => {
    const v = stats.get(x.id.videoId);
    return {
      videoId: x.id.videoId,
      title: decode(x.snippet?.title ?? ''),
      channel: decode(x.snippet?.channelTitle ?? ''),
      description: decode(x.snippet?.description ?? ''),
      thumb: x.snippet?.thumbnails?.medium?.url ?? x.snippet?.thumbnails?.default?.url,
      views: Number(v?.statistics?.viewCount ?? 0),
      durationSec: isoSec(v?.contentDetails?.duration),
      url: `https://youtube.com/shorts/${x.id.videoId}`,
      ...(num(v?.statistics?.likeCount) !== undefined && { likes: num(v.statistics.likeCount) }),
      ...(num(v?.statistics?.commentCount) !== undefined && { comments: num(v.statistics.commentCount) }),
      ...(x.snippet?.publishedAt && { publishedAt: x.snippet.publishedAt }),
      ...(x.snippet?.channelId && { channelId: x.snippet.channelId }),
      ...(subs.has(x.snippet?.channelId) && { subscribers: subs.get(x.snippet.channelId) }),
    };
  });
}
