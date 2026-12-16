import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { getSettings, saveSettings } from '../src/settings';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { runAs, slugForEmail } from '../src/context';
import { loadConfig } from '../src/config';
import * as store from '../src/store';
import { allUsers, forEachUser } from '../src/users';
import { tokenFile } from '../src/youtube/oauth';
import { fakeVerify, friendHeaders, useTempHome, work } from './helpers';

const KEYS = ['CUTLAB_OWNER_EMAIL', 'CUTLAB_USERS'];
const friend = { id: slugForEmail('friend@x.com'), email: 'friend@x.com', owner: false };

describe('사람별 데이터 분리', () => {
  let app: ReturnType<typeof buildApp>;
  const asFriend = friendHeaders();
  beforeEach(() => {
    useTempHome();
    process.env.CUTLAB_USERS = 'friend@x.com';
    app = buildApp({ verifyAccessJwt: fakeVerify });
  });
  afterEach(() => { for (const k of KEYS) delete process.env[k]; });

  const ownerProject = () => store.createProject({ work, targetSeconds: 60 } as any);

  it('friend sees only their own projects', async () => {
    await ownerProject();
    expect((await app.inject({ url: '/api/projects', headers: asFriend })).json()).toEqual([]);
    expect((await app.inject({ url: '/api/projects' })).json()).toHaveLength(1);
  });
  it('friend cannot open owner files even with the id', async () => {
    const p = await ownerProject();
    writeFileSync(join(store.projectDir(p.id), 'output.mp4'), 'x');
    expect((await app.inject({ url: `/api/projects/${p.id}/files/output.mp4`, headers: asFriend })).statusCode).toBe(404);
    expect((await app.inject({ url: `/api/projects/${p.id}/files/output.mp4` })).statusCode).toBe(200);
  });
  it.each([
    ['GET', '/api/folders/files'],
    ['POST', '/api/library/local'],
    ['POST', '/api/projects/abc/capcut-draft'],
  ])('%s %s is owner-only (403 for friends)', async (method, url) => {
    const r = await app.inject({ method: method as 'GET', url, headers: asFriend, payload: method === 'POST' ? {} : undefined });
    expect(r.statusCode).toBe(403);
    expect(r.json().message).toBe('이 기능은 CutLab을 켠 컴퓨터의 주인만 쓸 수 있어요');
  });
  it('owner still reaches owner-only routes', async () => {
    expect((await app.inject({ url: '/api/folders/files' })).statusCode).toBe(200);
  });
  it('friend settings never keep watchFolders', async () => {
    const put = await app.inject({ method: 'PUT', url: '/api/settings', headers: asFriend, payload: { watchFolders: ['~/Movies'] } });
    expect(put.json().watchFolders).toEqual([]);
    expect((await app.inject({ url: '/api/settings', headers: asFriend })).json().watchFolders).toEqual([]);
  });
  it('friend GET hides watchFolders the owner set', async () => {
    await app.inject({ method: 'PUT', url: '/api/settings', payload: { watchFolders: ['~/Movies'] } });
    expect((await app.inject({ url: '/api/settings' })).json().watchFolders).toEqual(['~/Movies']);
    expect((await app.inject({ url: '/api/settings', headers: asFriend })).json().watchFolders).toEqual([]);
  });
  it('youtube token is stored per person', () => {
    const home = process.env.CUTLAB_HOME!;
    expect(runAs(friend, tokenFile)).toBe(join(home, 'users', friend.id, 'youtube-token.json'));
    expect(tokenFile()).toBe(join(home, 'youtube-token.json'));
  });
  it('allUsers lists owner then friends', () => {
    expect(allUsers().map((u) => u.id)).toEqual(['owner', friend.id]);
  });
  it('startup recovery runs for every person', async () => {
    const p = await runAs(friend, async () => {
      const q = await store.createProject({ work, targetSeconds: 60 } as any);
      await store.updateProject(q.id, { status: 'rendering' } as any);
      return q;
    });
    await forEachUser(async () => { await store.recoverInterrupted(); });
    expect((await runAs(friend, () => store.getProject(p.id))).status).toBe('error');
    expect(existsSync(join(loadConfig().home, 'users', friend.id))).toBe(true);
  });
});

describe('사람별 업로드 슬롯과 복구 격리', () => {
  beforeEach(() => { useTempHome(); process.env.CUTLAB_USERS = 'friend@x.com'; });
  afterEach(() => { for (const k of KEYS) delete process.env[k]; });

  it('forEachUser continues after one person fails', async () => {
    const seen: string[] = [];
    const errs: string[] = [];
    await forEachUser(async () => {
      const id = (await import('../src/context')).currentUser().id;
      seen.push(id);
      if (id === 'owner') throw new Error('boom');
    }, (u) => errs.push(u.id));
    expect(seen).toEqual(['owner', friend.id]);
    expect(errs).toEqual(['owner']);
  });

  it('owner and friend can reserve the same next slot', async () => {
    const app = buildApp({ verifyAccessJwt: fakeVerify });
    const a = (await app.inject({ url: '/api/youtube/next-slot' })).json().at;
    const b = (await app.inject({ url: '/api/youtube/next-slot', headers: friendHeaders() })).json().at;
    expect(b).toBe(a);
  });
});

describe('경로 탈출 방어와 공유 효과음', () => {
  beforeEach(() => { useTempHome(); process.env.CUTLAB_USERS = 'friend@x.com'; });
  afterEach(() => { for (const k of KEYS) delete process.env[k]; });

  it('친구가 channelIcon에 상위 경로를 넣으면 400', async () => {
    const app = buildApp({ verifyAccessJwt: fakeVerify });
    const r = await app.inject({
      method: 'PUT', url: '/api/settings', headers: friendHeaders(),
      payload: { ...(await getSettings()), channelIcon: '../../youtube-token.json' },
    });
    expect(r.statusCode).toBe(400);
  });
  it('정상적인 아이콘 파일 이름은 저장된다', async () => {
    const s = await saveSettings({ channelIcon: 'logo.png' });
    expect(s.channelIcon).toBe('logo.png');
  });
  it('settings.json에 이미 들어 있는 상위 경로 아이콘은 렌더에 복사되지 않는다', async () => {
    const home = process.env.CUTLAB_HOME!;
    await writeFile(join(dirname(home), 'secret.png'), 'secret');
    await writeFile(join(home, 'settings.json'), JSON.stringify({ channelName: 'x', channelIcon: '../secret.png' }));
    const p = await store.createProject({ work, targetSeconds: 60 } as any);
    const { resolveChannelIcon } = await import('../src/render/render');
    const icon = await resolveChannelIcon(store.projectDir(p.id), await getSettings());
    expect(icon).toBeUndefined();
    expect(existsSync(join(store.projectDir(p.id), 'channel-icon.png'))).toBe(false);
  });
  it('효과음 폴더는 친구도 주인 것을 같이 쓴다', async () => {
    const { sfxDir } = await import('../src/sfx');
        const owner = sfxDir();
    expect(runAs(friend, () => sfxDir())).toBe(owner);
  });
});
