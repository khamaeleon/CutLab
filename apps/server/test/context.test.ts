import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { currentUser, runAs, slugForEmail } from '../src/context';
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
    const seen = await runAs(f, async () => {
      await new Promise((r) => setTimeout(r, 5));
      return currentUser().id;
    });
    expect(seen).toBe('f1');
  });
});
