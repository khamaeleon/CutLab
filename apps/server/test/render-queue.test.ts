import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { createRenderQueue } from '../src/render/queue';
import { runAs, slugForEmail } from '../src/context';
import { loadConfig } from '../src/config';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';

const friend = { id: slugForEmail('f@x.com'), email: 'f@x.com', owner: false };
const gate = () => { let open!: () => void; const p = new Promise<void>((r) => { open = r; }); return { p, open }; };
const tick = () => new Promise((r) => setTimeout(r, 20));

describe('렌더 대기열', () => {
  it('runs one at a time in order', async () => {
    const q = createRenderQueue();
    const order: string[] = [];
    const g = gate();
    const a = q.run('a', async () => { order.push('a-start'); await g.p; order.push('a-end'); });
    const b = q.run('b', async () => { order.push('b-start'); order.push('b-end'); });
    await tick();
    expect(order).toEqual(['a-start']);
    expect(q.waiting()).toEqual(['b']);
    g.open();
    await Promise.all([a, b]);
    expect(order).toEqual(['a-start', 'a-end', 'b-start', 'b-end']);
  });

  it('marks waiting projects with their position', async () => {
    useTempHome();
    const src = join(process.env.CUTLAB_HOME!, 's.mp4'); writeFileSync(src, 'x');
    const [p1, p2, p3] = await Promise.all([1, 2, 3].map(() => store.createProject({ file: src, prompt: 'x', work })));
    const q = createRenderQueue();
    const g = gate();
    const j1 = q.run(p1.id, () => g.p);
    const j2 = q.run(p2.id, async () => undefined);
    const j3 = q.run(p3.id, async () => undefined);
    await store.updateProject(p2.id, {});
    await store.updateProject(p3.id, {});
    expect((await store.getProject(p2.id)).renderQueue).toBe(1);
    expect((await store.getProject(p3.id)).renderQueue).toBe(2);
    expect((await store.getProject(p3.id)).status).toBe('rendering');
    g.open();
    await Promise.all([j1, j2, j3]);
    await store.updateProject(p3.id, {});
    expect((await store.getProject(p3.id)).renderQueue).toBeUndefined();
  });

  it('queued render runs in the enqueuer\'s home', async () => {
    const home = useTempHome();
    const src = join(home, 's.mp4'); writeFileSync(src, 'x');
    const q = createRenderQueue();
    const g = gate();
    const seen: string[] = [];
    const a = q.run('a', () => g.p);
    const bp = await runAs(friend, () => store.createProject({ file: src, prompt: 'x', work }));
    const b = runAs(friend, () => q.run(bp.id, async () => { seen.push(loadConfig().home); }));
    await runAs(friend, () => store.updateProject(bp.id, {}));
    expect((await runAs(friend, () => store.getProject(bp.id))).renderQueue).toBe(1);
    g.open();
    await Promise.all([a, b]);
    expect(seen).toEqual([join(home, 'users', friend.id)]);
  });

  it('a failing job does not block the next', async () => {
    const q = createRenderQueue();
    const a = q.run('a', async () => { throw new Error('boom'); });
    const b = q.run('b', async () => 'ok');
    await expect(a).rejects.toThrow('boom');
    await expect(b).resolves.toBe('ok');
  });

  it('a synchronously throwing job does not jam the queue', async () => {
    const q = createRenderQueue();
    const a = q.run('a', (() => { throw new Error('sync'); }) as () => Promise<void>);
    const b = q.run('b', async () => 'ok');
    await expect(a).rejects.toThrow('sync');
    await expect(b).resolves.toBe('ok');
  });

  it('the same id enqueued twice shares one entry', async () => {
    const q = createRenderQueue();
    const g = gate();
    let runs = 0;
    const a = q.run('a', async () => { runs++; await g.p; });
    const a2 = q.run('a', async () => { runs++; });
    expect(a2).toBe(a);
    g.open();
    await a;
    expect(runs).toBe(1);
    await q.run('a', async () => { runs++; });
    expect(runs).toBe(2);
  });
});
