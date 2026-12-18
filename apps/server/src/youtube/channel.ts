import { writeFile } from 'node:fs/promises';
import { apiKey } from './search';

export type ChannelInfo = { id: string; name: string; handle?: string; tagline?: string; avatarUrl?: string };

/** 채널 주소(…/channel/UC…, …/@handle, @handle, UC…)에서 조회 조건을 뽑는다. */
export function parseChannelRef(input: string): { id: string } | { handle: string } | undefined {
  const s = input.trim();
  const id = /(?:^|\/channel\/)(UC[\w-]{22})(?:[/?#]|$)/.exec(s)?.[1];
  if (id) return { id };
  const handle = /(?:^|youtube\.com\/)@([\w.-]{3,30})(?:[/?#]|$)/.exec(s)?.[1];
  return handle ? { handle } : undefined;
}

/** YouTube Data API로 채널 이름·핸들·소개 첫 줄·프로필 이미지를 가져온다. */
export async function fetchChannel(input: string, fetchImpl: typeof fetch = fetch): Promise<ChannelInfo> {
  const key = apiKey();
  if (!key) throw new Error('채널 정보를 가져오려면 .env의 YOUTUBE_API_KEY가 필요해요');
  const ref = parseChannelRef(input);
  if (!ref) throw new Error('채널 주소를 알아보지 못했어요. 예: https://www.youtube.com/channel/UC… 또는 @채널핸들');
  const params = new URLSearchParams({ part: 'snippet', key, ...('id' in ref ? { id: ref.id } : { forHandle: `@${ref.handle}` }) });
  const res = await fetchImpl(`https://www.googleapis.com/youtube/v3/channels?${params}`);
  const body = (await res.json().catch(() => ({}))) as { items?: Array<{ id: string; snippet: { title?: string; customUrl?: string; description?: string; thumbnails?: Record<string, { url?: string }> } }> };
  if (!res.ok) throw new Error(`YouTube에서 채널 정보를 가져오지 못했어요 (${res.status})`);
  const item = body.items?.[0];
  if (!item) throw new Error('채널을 찾지 못했어요');
  const s = item.snippet;
  const tagline = (s.description ?? '').split('\n').map((l) => l.trim()).find(Boolean);
  const thumb = s.thumbnails?.high?.url ?? s.thumbnails?.medium?.url ?? s.thumbnails?.default?.url;
  return {
    id: item.id,
    name: String(s.title ?? '').slice(0, 40),
    ...(s.customUrl && { handle: s.customUrl.startsWith('@') ? s.customUrl : `@${s.customUrl}` }),
    ...(tagline && { tagline: tagline.slice(0, 40) }),
    ...(thumb && { avatarUrl: thumb }),
  };
}

/** 채널 프로필 이미지를 받는다(YouTube 이미지 서버만). */
export async function downloadAvatar(url: string, outFile: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!/^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//.test(url)) throw new Error('YouTube 프로필 이미지 주소가 아니에요');
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`프로필 이미지를 받지 못했어요 (${res.status})`);
  await writeFile(outFile, Buffer.from(await res.arrayBuffer()));
}
