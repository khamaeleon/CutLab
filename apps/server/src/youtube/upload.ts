import { readFile, rm, stat } from 'node:fs/promises';
import { execa } from 'execa';
import { getAccessToken } from './oauth';

export type UploadInput = {
  file: string;
  thumbnail?: string;
  title: string;
  description: string;
  tags: string[];
  privacy: 'public' | 'private';
  /** 예약 공개(ISO). privacy는 private여야 한다. */
  publishAt?: string;
  synthetic: boolean;
};
export type UploadResult = { videoId: string; url: string; thumbnailError?: string };

async function errorText(res: Response): Promise<string> {
  const j = (await res.json().catch(() => null)) as any;
  return j?.error?.message ?? j?.error?.errors?.[0]?.reason ?? `HTTP ${res.status}`;
}

/** YouTube Data API v3 재개 가능 업로드 + 썸네일 설정(실패는 무시하고 알려 줌). */
export async function uploadVideo(o: UploadInput, fetchImpl: typeof fetch): Promise<UploadResult> {
  let token = await getAccessToken(fetchImpl);
  const size = (await stat(o.file)).size;
  const meta = {
    snippet: { title: o.title, description: o.description, tags: o.tags, categoryId: '24' },
    status: { privacyStatus: o.privacy, ...(o.publishAt && { publishAt: o.publishAt }), selfDeclaredMadeForKids: false, containsSyntheticMedia: o.synthetic },
  };
  const begin = () =>
    fetchImpl('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(size),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify(meta),
    });
  let start = await begin();
  if (start.status === 401) {
    // 저장된 토큰이 아직 안 끝났어도 구글에서 철회됐을 수 있다 → 강제로 갱신하고 한 번만 다시.
    token = await getAccessToken(fetchImpl, { force: true });
    start = await begin();
  }
  const location = start.headers.get('location');
  if (!start.ok || !location) {
    const msg = await errorText(start);
    throw new Error(/quota/i.test(msg) ? '오늘 YouTube 업로드 한도(하루 약 6편)를 다 썼어요. 내일 다시 시도해 주세요' : `업로드 시작 실패: ${msg}`);
  }
  const put = await fetchImpl(location, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'video/mp4', 'Content-Length': String(size) },
    body: await readFile(o.file),
  });
  if (!put.ok) throw new Error(`영상 전송 실패: ${await errorText(put)}`);
  const videoId = ((await put.json().catch(() => ({}))) as any).id as string | undefined;
  if (!videoId) throw new Error('업로드 응답에 영상 ID가 없어요. YouTube 스튜디오에서 확인해 주세요');
  const result: UploadResult = { videoId, url: `https://youtube.com/shorts/${videoId}` };

  if (o.thumbnail) {
    // YouTube 썸네일은 2MB 이하 → jpg로 줄여서 보낸다.
    const jpg = `${o.thumbnail}.upload.jpg`;
    try {
      await execa('ffmpeg', ['-v', 'error', '-y', '-i', o.thumbnail, '-q:v', '4', jpg]);
      const res = await fetchImpl(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}&uploadType=media`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' },
        body: await readFile(jpg),
      });
      if (!res.ok) result.thumbnailError = await errorText(res);
    } catch (e) {
      result.thumbnailError = (e as Error).message;
    } finally {
      await rm(jpg, { force: true });
    }
  }
  return result;
}
