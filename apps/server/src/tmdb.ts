import { loadConfig } from './config';

export type TmdbMediaType = 'movie' | 'tv';
export type TmdbSearchResult = {
  id: number;
  mediaType: TmdbMediaType;
  title: string;
  year?: string;
  overview: string;
  posterUrl?: string;
};
export type TmdbWorkDetails = TmdbSearchResult & {
  director?: string;
  cast: string[];
};

class TmdbError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const tmdbConfigured = () => Boolean(loadConfig().tmdbAccessToken);

async function tmdbGet(path: string, fetchImpl: typeof fetch): Promise<any> {
  const token = loadConfig().tmdbAccessToken;
  if (!token) throw new TmdbError(503, 'TMDB API를 쓰려면 .env에 TMDB_API_READ_ACCESS_TOKEN을 설정해 주세요');
  const response = await fetchImpl(`https://api.themoviedb.org/3${path}`, {
    headers: { accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  const body = await response.json().catch(() => ({})) as any;
  if (!response.ok) {
    const status = response.status === 401 ? 503 : 502;
    const message = response.status === 401
      ? 'TMDB API 토큰이 올바르지 않아요. TMDB API Read Access Token을 확인해 주세요'
      : body?.status_message ?? 'TMDB에서 정보를 가져오지 못했어요';
    throw new TmdbError(status, message);
  }
  return body;
}

const yearOf = (date: unknown) => typeof date === 'string' && /^\d{4}/.test(date) ? date.slice(0, 4) : undefined;
const posterOf = (path: unknown) => typeof path === 'string' && path.startsWith('/')
  ? `https://image.tmdb.org/t/p/w185${path}`
  : undefined;

export async function searchTmdb(query: string, fetchImpl: typeof fetch = fetch): Promise<TmdbSearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const params = new URLSearchParams({ query: q, language: 'ko-KR', include_adult: 'false', page: '1' });
  const response = await tmdbGet(`/search/multi?${params}`, fetchImpl);
  const results = (Array.isArray(response.results) ? response.results : [])
    .filter((item: any) => (item.media_type === 'movie' || item.media_type === 'tv') && Number.isInteger(item.id))
    .map((item: any) => ({
      id: item.id,
      mediaType: item.media_type,
      title: String(item.title ?? item.name ?? ''),
      ...(yearOf(item.release_date ?? item.first_air_date) && { year: yearOf(item.release_date ?? item.first_air_date) }),
      overview: typeof item.overview === 'string' ? item.overview : '',
      ...(posterOf(item.poster_path) && { posterUrl: posterOf(item.poster_path) }),
      popularity: Number(item.popularity) || 0,
    })) as Array<TmdbSearchResult & { popularity: number }>;
  return results
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, 15)
    .map(({ popularity: _popularity, ...item }) => item);
}

export async function getTmdbDetails(mediaType: TmdbMediaType, id: number, fetchImpl: typeof fetch = fetch): Promise<TmdbWorkDetails> {
  const params = new URLSearchParams({ language: 'ko-KR', append_to_response: 'credits' });
  const data = await tmdbGet(`/${mediaType}/${id}?${params}`, fetchImpl);
  const title = String(data.title ?? data.name ?? '');
  const crew = Array.isArray(data.credits?.crew) ? data.credits.crew : [];
  const directors = mediaType === 'movie'
    ? crew.filter((person: any) => person.job === 'Director').map((person: any) => person.name)
    : (Array.isArray(data.created_by) && data.created_by.length
      ? data.created_by.map((person: any) => person.name)
      : crew.filter((person: any) => person.job === 'Director').map((person: any) => person.name));
  return {
    id,
    mediaType,
    title,
    ...(yearOf(data.release_date ?? data.first_air_date) && { year: yearOf(data.release_date ?? data.first_air_date) }),
    overview: typeof data.overview === 'string' ? data.overview : '',
    ...(posterOf(data.poster_path) && { posterUrl: posterOf(data.poster_path) }),
    ...(directors.length && { director: [...new Set(directors)].slice(0, 3).join(', ') }),
    cast: (Array.isArray(data.credits?.cast) ? data.credits.cast : []).slice(0, 8).map((person: any) => String(person.name)).filter(Boolean),
  };
}
