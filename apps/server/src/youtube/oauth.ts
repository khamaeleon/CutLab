import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { loadConfig } from '../config';
import { writeJsonAtomic } from '../util/fs';

type Token = { refresh_token: string; access_token: string; expiry: number };

export const SCOPE = 'https://www.googleapis.com/auth/youtube.upload';
export const tokenFile = () => join(loadConfig().home, 'youtube-token.json');
/** 원격 접속이면 PUBLIC_URL(끝 `/` 제거) 기반, 아니면 로컬 주소. 원격인데 PUBLIC_URL이 비면 빈 문자열. */
export function redirectUri(remote: boolean): string {
  if (!remote) return `http://127.0.0.1:${loadConfig().port}/api/youtube/callback`;
  const base = (process.env.PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
  return base ? `${base}/api/youtube/callback` : '';
}
const creds = () => ({ id: process.env.YT_CLIENT_ID ?? '', secret: process.env.YT_CLIENT_SECRET ?? '' });

export const isConfigured = () => Boolean(creds().id && creds().secret);
export const isConnected = () => existsSync(tokenFile());

export const RECONNECT = 'YouTube 연결이 끊겼어요. 설정에서 다시 연결해 주세요';

export function authUrl(state: string, redirect: string): string {
  const q = new URLSearchParams({
    client_id: creds().id, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function save(t: Token) {
  await mkdir(loadConfig().home, { recursive: true });
  await writeJsonAtomic(tokenFile(), t);
  await chmod(tokenFile(), 0o600);
}

async function tokenRequest(fetchImpl: typeof fetch, params: Record<string, string>) {
  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: creds().id, client_secret: creds().secret, ...params }).toString(),
  });
  const j = (await res.json().catch(() => ({}))) as any;
  return { ok: res.ok, j };
}

export async function exchangeCode(code: string, redirect: string, fetchImpl: typeof fetch): Promise<void> {
  const { ok, j } = await tokenRequest(fetchImpl, { code, grant_type: 'authorization_code', redirect_uri: redirect });
  if (!ok || !j.refresh_token) throw new Error(`구글 인증에 실패했어요: ${j.error_description ?? j.error ?? '알 수 없는 오류'}`);
  await save({ refresh_token: j.refresh_token, access_token: j.access_token, expiry: Date.now() + Number(j.expires_in ?? 3600) * 1000 });
}

/** 1분 이상 남은 토큰은 그대로, 아니면 갱신. 갱신이 거부되면(철회·만료) 토큰을 지우고 다시 연결하라고 알린다. */
export async function getAccessToken(fetchImpl: typeof fetch, o: { force?: boolean } = {}): Promise<string> {
  if (!isConfigured()) throw new Error('YouTube 연결 정보(YT_CLIENT_ID, YT_CLIENT_SECRET)가 .env에 없어요');
  if (!isConnected()) throw new Error(RECONNECT);
  const t = JSON.parse(await readFile(tokenFile(), 'utf8')) as Token;
  if (!o.force && t.access_token && t.expiry > Date.now() + 60_000) return t.access_token;
  const { ok, j } = await tokenRequest(fetchImpl, { refresh_token: t.refresh_token, grant_type: 'refresh_token' });
  if (!ok || !j.access_token) {
    if (j.error === 'invalid_grant' || j.error === 'unauthorized_client') await rm(tokenFile(), { force: true });
    throw new Error(j.error === 'invalid_grant' || j.error === 'unauthorized_client' ? RECONNECT : `구글 토큰 갱신 실패: ${j.error ?? '네트워크 오류'}`);
  }
  await save({ ...t, access_token: j.access_token, expiry: Date.now() + Number(j.expires_in ?? 3600) * 1000 });
  return j.access_token;
}

export async function disconnect(fetchImpl: typeof fetch): Promise<void> {
  if (!isConnected()) return;
  try {
    const t = JSON.parse(await readFile(tokenFile(), 'utf8')) as Token;
    await fetchImpl(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t.refresh_token)}`, { method: 'POST' });
  } catch {
    /* 철회 실패해도 로컬 토큰은 지운다 */
  }
  await rm(tokenFile(), { force: true });
}
