import { useEffect, useState } from 'react';
import { api } from './api';

export type Me = { email: string; owner: boolean; shared: boolean };

// 한 번만 불러와 모듈에 기억한다. 실패하면 "주인 아님, 공유 아님"으로 본다.
let cached: Me | null = null;
let pending: Promise<Me> | null = null;

const load = (): Promise<Me> => {
  // 실패는 기억하지 않는다: 다음에 화면이 뜰 때 다시 시도한다.
  pending ??= api
    .me()
    .then((m) => (cached = m))
    .catch(() => {
      pending = null;
      return { email: '', owner: false, shared: false };
    });
  return pending;
};

/** 불러오기 전에는 null — 주인 전용 요소는 이때 숨긴다. */
export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(cached);
  useEffect(() => {
    if (cached) return;
    let alive = true;
    void load().then((m) => alive && setMe(m));
    return () => {
      alive = false;
    };
  }, []);
  return me;
}

/** 테스트끼리 기억한 값이 새지 않게 비운다. */
export function resetMeForTests(): void {
  cached = null;
  pending = null;
}

export const QUOTA_NOTE = '업로드 한도는 하루 약 6편이고, 함께 쓰는 사람과 나눠 써요.';
