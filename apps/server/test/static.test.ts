import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { useTempHome } from './helpers';

function makeDist(): string {
  const dist = mkdtempSync(join(tmpdir(), 'cutlab-dist-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<html>hello</html>');
  writeFileSync(join(dist, 'assets', 'app-abc123.js'), 'console.log(1)');
  return dist;
}

describe('빌드된 웹 내보내기', () => {
  beforeEach(() => {
    useTempHome();
  });

  it('serves the built web at / when dist exists', async () => {
    const app = buildApp({ webDist: makeDist() });
    const r = await app.inject({ url: '/' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('hello');
  });
  it('serves hashed asset files', async () => {
    const app = buildApp({ webDist: makeDist() });
    const r = await app.inject({ url: '/assets/app-abc123.js' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toBe('console.log(1)');
  });
  it('api still wins over static', async () => {
    const app = buildApp({ webDist: makeDist() });
    const r = await app.inject({ url: '/api/me' });
    expect(r.json()).toMatchObject({ owner: true });
  });
  it('no dist folder: / is 404 and api works', async () => {
    const app = buildApp({ webDist: join(tmpdir(), 'cutlab-no-such-dist') });
    expect((await app.inject({ url: '/' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/me' })).statusCode).toBe(200);
  });
});
