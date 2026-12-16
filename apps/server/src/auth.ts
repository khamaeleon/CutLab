import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ownerUser, slugForEmail, type User } from './context';

export type VerifyJwt = (token: string) => Promise<{ email: string }>;
type Headers = Record<string, string | string[] | undefined>;

const MSG_401 = '로그인이 필요해요. 주소로 다시 접속해 주세요';
const MSG_403 = '이 계정은 CutLab을 쓸 수 없어요. 주인에게 이메일을 등록해 달라고 해 주세요';

/** `https://x.cloudflareaccess.com/` 처럼 붙여 넣어도 도메인만 남긴다. */
export function normalizeTeamDomain(raw: string): string {
  return raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/** Access 팀 도메인·AUD가 있으면 JWT 검증기, 없으면 null(원격 요청은 모두 401). */
export function accessVerifier(): VerifyJwt | null {
  const team = normalizeTeamDomain(process.env.CF_ACCESS_TEAM_DOMAIN ?? '');
  const aud = (process.env.CF_ACCESS_AUD ?? '').trim();
  if (!team || !aud) return null;
  let jwks = jwksCache.get(team);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`));
    jwksCache.set(team, jwks);
  }
  const keys = jwks;
  return async (token) => {
    const { payload } = await jwtVerify(token, keys, { issuer: `https://${team}`, audience: aud, requiredClaims: ['exp'] });
    if (typeof payload.email !== 'string' || !payload.email) throw new Error('email 없음');
    return { email: payload.email };
  };
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** 터널을 거치지 않은 로컬 요청인가: Cloudflare 헤더가 없고 Host가 localhost/127.0.0.1. */
export function isLocalRequest(headers: Headers): boolean {
  if (first(headers['cf-connecting-ip']) || first(headers['cf-ray'])) return false;
  const host = (first(headers.host) ?? '').toLowerCase();
  const name = host.startsWith('[') ? host : host.replace(/:\d+$/, '');
  return name === 'localhost' || name === '127.0.0.1' || /^\[::1\](:\d+)?$/.test(host);
}

/** CUTLAB_USERS(쉼표 구분)를 소문자 목록으로. */
export function allowedFriends(): string[] {
  return (process.env.CUTLAB_USERS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export async function resolveUser(
  headers: Headers,
  verify: VerifyJwt | null,
): Promise<User | { status: 401 | 403; message: string }> {
  if (isLocalRequest(headers)) return ownerUser();
  const token = first(headers['cf-access-jwt-assertion']);
  if (!verify || !token) return { status: 401, message: MSG_401 };
  let email: string;
  try {
    email = (await verify(token)).email.trim().toLowerCase();
  } catch {
    return { status: 401, message: MSG_401 };
  }
  if (!email) return { status: 401, message: MSG_401 };
  const owner = ownerUser();
  if (owner.email && email === owner.email) return owner;
  if (allowedFriends().includes(email)) return { id: slugForEmail(email), email, owner: false };
  return { status: 403, message: MSG_403 };
}
