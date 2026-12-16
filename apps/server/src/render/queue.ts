import { AsyncResource } from 'node:async_hooks';
import { updateProject } from '../store';

type Entry = { id: string; start: () => void; refresh: () => void };

/**
 * 서버 전체에서 렌더를 한 번에 하나씩만 돌리는 대기열.
 * 작업과 대기 순서 갱신은 모두 넣은 사람의 컨텍스트에 묶어서(AsyncResource.bind),
 * 대기열 루프가 누구 컨텍스트에서 돌든 그 사람의 폴더에만 쓰게 한다.
 */
export function createRenderQueue() {
  const waitingList: Entry[] = [];
  let running = false;

  const refreshAll = () => waitingList.forEach((e) => e.refresh());

  const pump = () => {
    if (running) return;
    const next = waitingList.shift();
    if (!next) return;
    running = true;
    refreshAll();
    next.start();
  };

  // 실행 중이거나 기다리는 프로젝트의 약속. 같은 id를 또 넣으면 이걸 돌려준다.
  const active = new Map<string, Promise<unknown>>();

  function run<T>(id: string, job: () => Promise<T>): Promise<T> {
    const existing = active.get(id);
    if (existing) return existing as Promise<T>;
    const promise = enqueue(id, job);
    active.set(id, promise);
    const clear = () => { if (active.get(id) === promise) active.delete(id); };
    promise.then(clear, clear);
    return promise;
  }

  function enqueue<T>(id: string, job: () => Promise<T>): Promise<T> {
    const bound = AsyncResource.bind(job);
    return new Promise<T>((resolve, reject) => {
      let marked = false;
      const entry: Entry = {
        id,
        start: AsyncResource.bind(() => {
          // 대기 표시를 지운다(프로젝트별 잠금이 순서를 지켜 렌더가 쓰는 rendering 상태보다 먼저 반영된다)
          if (marked) void updateProject(id, { renderQueue: undefined }).catch(() => undefined);
          // 동기로 던지는 작업도 대기열을 멈추지 않게 Promise로 감싼다
          let started: Promise<T>;
          try { started = bound(); } catch (e) { started = Promise.reject(e); }
          started
            .then(resolve, reject)
            .finally(() => { running = false; pump(); });
        }),
        refresh: AsyncResource.bind(() => {
          const n = waitingList.indexOf(entry) + 1;
          if (n > 0) marked = true;
          if (n > 0) void updateProject(id, { status: 'rendering', renderProgress: 0, renderQueue: n }).catch(() => undefined);
        }),
      };
      waitingList.push(entry);
      if (running) entry.refresh();
      pump();
    });
  }

  return { run, waiting: () => waitingList.map((e) => e.id) };
}
