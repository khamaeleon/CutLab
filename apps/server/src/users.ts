import { allowedFriends } from './auth';
import { HttpError } from './app';
import { currentUser, ownerUser, runAs, slugForEmail, type User } from './context';

/** 주인 + CUTLAB_USERS의 친구들. */
export function allUsers(): User[] {
  const friends = allowedFriends().map((email): User => ({ id: slugForEmail(email), email, owner: false }));
  return [ownerUser(), ...friends];
}

/** 각 사람의 컨텍스트에서 순서대로 실행한다(시작 시 복구용). */
export async function forEachUser(fn: () => Promise<void>): Promise<void> {
  for (const u of allUsers()) await runAs(u, fn);
}

/** 주인 전용 기능 가드. */
export function requireOwner(): void {
  if (!currentUser().owner) throw new HttpError(403, '이 기능은 CutLab을 켠 컴퓨터의 주인만 쓸 수 있어요');
}
