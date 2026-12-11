import React, { useState } from 'react';
import type { LibraryItem } from '../api';

export const usable = (it?: LibraryItem) => !!it?.file && (it.status === 'ready' || it.status === 'processing');

/** 고른 영상을 바로 클립으로 쓴다. 아직 받는 중이면 다 받는 대로 쓴다. */
export function useAutoUse(items: LibraryItem[], use: (it: LibraryItem) => void) {
  const [waiting, setWaiting] = useState<string[]>([]);
  React.useEffect(() => {
    if (!waiting.length) return;
    const done = waiting.filter((id) => usable(items.find((i) => i.id === id)));
    const failed = waiting.filter((id) => items.find((i) => i.id === id)?.status === 'error');
    if (!done.length && !failed.length) return;
    for (const id of done) use(items.find((i) => i.id === id)!);
    setWaiting((w) => w.filter((id) => !done.includes(id) && !failed.includes(id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);
  return (it: LibraryItem) => {
    if (usable(it)) use(it);
    else setWaiting((w) => (w.includes(it.id) ? w : [...w, it.id]));
  };
}
