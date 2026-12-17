import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { accessVerifier, normalizeTeamDomain } from '../src/auth';
import { buildApp } from '../src/app';
import { currentUser, ownerUser } from '../src/context';
import { useTempHome } from './helpers';

const remote = { host: 'cutlab.example.com', 'cf-ray': 'x', 'cf-connecting-ip': '1.2.3.4' };
const KEYS = ['CUTLAB_OWNER_EMAIL', 'CUTLAB_USERS', 'CF_ACCESS_TEAM_DOMAIN', 'CF_ACCESS_AUD'];
const fake = async (t: string) => {
  if (!t.startsWith('ok:')) throw new Error('bad');
  return { email: t.slice(3) };
};

describe('Cloudflare Access 인증', () => {
  beforeEach(() => {
    useTempHome();
    for (const k of KEYS) delete process.env[k];
  });
  afterEach(() => {
    for (const k of KEYS) delete process.env[k];
  });
  const jwt = (v: string) => ({ ...remote, 'cf-access-jwt-assertion': v });

  it('plain local request is the owner', async () => {
    const app = buildApp({ verifyAccessJwt: fake });
    expect((await app.inject({ url: '/api/me' })).json()).toMatchObject({ owner: true, shared: false });
  });
  it('tunnel request without JWT is 401, not owner', async () => {
    const app = buildApp({ verifyAccessJwt: fake });
    const r = await app.inject({ url: '/api/me', headers: remote });
    expect(r.statusCode).toBe(401);
    expect(r.json().message).toBe('로그인이 필요해요. 주소로 다시 접속해 주세요');
  });
  it('localhost Host but with Cf-Ray is still remote', async () => {
    const app = buildApp({ verifyAccessJwt: fake });
    expect((await app.inject({ url: '/api/me', headers: { host: '127.0.0.1:5178', 'cf-ray': 'x' } })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/me', headers: { host: 'localhost', 'cf-connecting-ip': '1.1.1.1' } })).statusCode).toBe(401);
  });
  it('non-local Host without CF headers is 401', async () => {
    const app = buildApp({ verifyAccessJwt: fake });
    expect((await app.inject({ url: '/api/me', headers: { host: 'cutlab.example.com' } })).statusCode).toBe(401);
  });
  it('valid JWT for a listed friend; handler sees the friend', async () => {
    process.env.CUTLAB_USERS = 'friend@x.com';
    const app = buildApp({ verifyAccessJwt: fake });
    let seen = '';
    app.get('/api/who', async () => { seen = currentUser().id; return {}; });
    const r = await app.inject({ url: '/api/me', headers: jwt('ok:Friend@X.com') });
    expect(r.json()).toEqual({ email: 'friend@x.com', owner: false, shared: true });
    await app.inject({ url: '/api/who', headers: jwt('ok:Friend@X.com') });
    expect(seen).toMatch(/^friend-x-com-[0-9a-f]{6}$/);
    // 다음 로컬 요청은 다시 주인
    await app.inject({ url: '/api/who' });
    expect(seen).toBe('owner');
  });
  it('valid JWT for the owner email is the owner', async () => {
    process.env.CUTLAB_OWNER_EMAIL = 'Me@x.com';
    const app = buildApp({ verifyAccessJwt: fake });
    const r = await app.inject({ url: '/api/me', headers: jwt('ok:me@x.com') });
    expect(r.json()).toEqual({ email: 'me@x.com', owner: true, shared: false });
  });
  it('valid JWT but unlisted email is 403', async () => {
    process.env.CUTLAB_USERS = 'friend@x.com';
    const app = buildApp({ verifyAccessJwt: fake });
    const r = await app.inject({ url: '/api/me', headers: jwt('ok:stranger@x.com') });
    expect(r.statusCode).toBe(403);
    expect(r.json().message).toBe('이 계정은 CutLab을 쓸 수 없어요. 주인에게 이메일을 등록해 달라고 해 주세요');
  });
  it('invalid JWT is 401', async () => {
    const app = buildApp({ verifyAccessJwt: fake });
    expect((await app.inject({ url: '/api/me', headers: jwt('garbage') })).statusCode).toBe(401);
  });
  it('no CF config: remote is 401 even with a JWT header', async () => {
    const app = buildApp();
    expect((await app.inject({ url: '/api/me', headers: jwt('ok:me@x.com') })).statusCode).toBe(401);
  });

  it('normalizes the team domain', () => {
    expect(normalizeTeamDomain(' https://team.cloudflareaccess.com// ')).toBe('team.cloudflareaccess.com');
    expect(normalizeTeamDomain('http://t.x.com/')).toBe('t.x.com');
    process.env.CF_ACCESS_TEAM_DOMAIN = 'https://team.cloudflareaccess.com/';
    process.env.CF_ACCESS_AUD = 'aud';
    expect(accessVerifier()).not.toBeNull();
  });
  it('trims the owner email', () => {
    process.env.CUTLAB_OWNER_EMAIL = '  Me@X.com ';
    expect(ownerUser().email).toBe('me@x.com');
  });

  it('friend identity reaches JSON and multipart POST handlers over a real socket', async () => {
    process.env.CUTLAB_USERS = 'friend@x.com';
    const app = buildApp({ verifyAccessJwt: fake });
    const seen: string[] = [];
    app.post('/api/t/json', async (req) => { seen.push(currentUser().id); return { ok: true, b: req.body }; });
    app.post('/api/t/multi', async (req) => {
      const f = await req.file();
      await f?.toBuffer();
      seen.push(currentUser().id);
      return { ok: true };
    });
    await app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
      const h = { 'cf-ray': 'x', 'cf-connecting-ip': '1.2.3.4', 'cf-access-jwt-assertion': 'ok:friend@x.com' };
      const j = await fetch(`${base}/api/t/json`, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: '{"a":1}' });
      expect(j.status).toBe(200);
      const fd = new FormData();
      fd.append('file', new Blob(['hello']), 'a.txt');
      const m = await fetch(`${base}/api/t/multi`, { method: 'POST', headers: h, body: fd });
      expect(m.status).toBe(200);
      expect(seen).toHaveLength(2);
      for (const id of seen) expect(id).toMatch(/^friend-x-com-[0-9a-f]{6}$/);
    } finally {
      await app.close();
    }
  });
});
