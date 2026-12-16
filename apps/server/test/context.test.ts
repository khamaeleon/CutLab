import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { currentUser, enterAs, ownerUser, runAs, slugForEmail } from '../src/context';
import { useTempHome } from './helpers';

describe('사람 컨텍스트', () => {
  it('outside any context the owner home is used', () => {
    const home = useTempHome();
    expect(loadConfig().home).toBe(home);
  });
  it('a friend gets users/<slug> under the base home', () => {
    const home = useTempHome();
    const f = { id: slugForEmail('Friend.One@Gmail.com'), email: 'friend.one@gmail.com', owner: false };
    expect(runAs(f, () => loadConfig().home)).toBe(join(home, 'users', f.id));
    expect(f.id).toMatch(/^friend-one-gmail-com-[0-9a-f]{6}$/);
  });
  it('context survives awaits and detached promises', async () => {
    useTempHome();
    const f = { id: 'f1', email: 'f@x.com', owner: false };
    let p!: Promise<string>;
    runAs(f, () => {
      p = (async () => {
        await new Promise((r) => setTimeout(r, 5));
        return currentUser().id;
      })();
    });
    expect(currentUser().id).toBe('owner');
    expect(await p).toBe('f1');
    expect(currentUser().id).toBe('owner');
  });
  it('enterAs keeps the user across awaits', async () => {
    useTempHome();
    const f = { id: 'f2', email: 'f2@x.com', owner: false };
    await (async () => {
      enterAs(f);
      await new Promise((r) => setTimeout(r, 1));
      expect(currentUser().id).toBe(f.id);
    })();
  });
  it('ownerUser re-reads CUTLAB_OWNER_EMAIL', () => {
    const prev = process.env.CUTLAB_OWNER_EMAIL;
    process.env.CUTLAB_OWNER_EMAIL = 'Me@X.com';
    try {
      expect(ownerUser().email).toBe('me@x.com');
    } finally {
      if (prev === undefined) delete process.env.CUTLAB_OWNER_EMAIL;
      else process.env.CUTLAB_OWNER_EMAIL = prev;
    }
  });
});
