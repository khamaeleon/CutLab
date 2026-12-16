import { allowedFriends } from './auth';
import { HttpError } from './http-error';
import { currentUser, ownerUser, runAs, slugForEmail, type User } from './context';

/** 주인 + CUTLAB_USERS의 친구들. */
export function allUsers(): User[] {
  const friends = allowedFriends().map((email): User => ({ id: slugForEmail(email), email, owner: false }));
  return [ownerUser(), ...friends];
}

/** 각 사람의 컨텍스트에서 순서대로 실행한다(시작 시 복구용). */
export async function forEachUser(fn: () => Promise<void>, onError?: (u: User, e: unknown) => void): Promise<void> {
  for (const u of allUsers()) {
    if (!onError) { await runAs(u, fn); continue; }
    try {
      await runAs(u, fn);
    } catch (e) {
      onError(u, e); // 한 사람의 폴더가 망가져도 나머지는 계속한다
    }
  }
}

/** 주인 전용 기능 가드. */
export function requireOwner(): void {
  if (!currentUser().owner) throw new HttpError(403, '이 기능은 CutLab을 켠 컴퓨터의 주인만 쓸 수 있어요');
}
