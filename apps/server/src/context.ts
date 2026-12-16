import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

/** 요청을 보낸 사람. 주인은 id가 'owner', 친구는 이메일에서 만든 slug. */
export type User = { id: string; email: string; owner: boolean };

const als = new AsyncLocalStorage<User>();

/** 주인 계정. 환경 변수는 호출할 때마다 읽는다(테스트에서 바꿀 수 있게). */
export function ownerUser(): User {
  return { id: 'owner', email: (process.env.CUTLAB_OWNER_EMAIL ?? '').trim().toLowerCase(), owner: true };
}

/** 지금 실행 중인 사람. 컨텍스트 밖이면 주인이다. */
export function currentUser(): User {
  return als.getStore() ?? ownerUser();
}

export function runAs<T>(user: User, fn: () => T): T {
  return als.run(user, fn);
}

/** 이후의 비동기 흐름 전체를 이 사람으로 둔다(Fastify 훅용). */
export function enterAs(user: User): void {
  als.enterWith(user);
}

/** 이메일 → 폴더 이름. 소문자·영숫자만 남기고, 충돌을 피하려 해시 6자를 붙인다. */
export function slugForEmail(email: string): string {
  const lower = email.trim().toLowerCase();
  const base = lower.replace(/[^a-z0-9]/g, '-').slice(0, 30);
  const hash = createHash('sha1').update(lower).digest('hex').slice(0, 6);
  return `${base}-${hash}`;
}
