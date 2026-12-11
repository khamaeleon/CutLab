export type Range = { start: number; end: number };
export const MIN_LEN = 1;
const r1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, a: number, b: number) => (b < a ? a : Math.min(b, Math.max(a, n)));

/** 트랙 위 포인터 x좌표 → 초 */
export function secAt(clientX: number, left: number, width: number, duration: number): number {
  if (width <= 0) return 0;
  return r1(clamp(((clientX - left) / width) * duration, 0, duration));
}

/** 손잡이 끌기: start/end는 목표 시각, move는 이동량(초). 최소 1초, 영상 밖으로 못 나감. */
export function dragRange(r: Range, mode: 'start' | 'end' | 'move', v: number, duration: number): Range {
  if (mode === 'start') return { start: r1(clamp(v, 0, r.end - MIN_LEN)), end: r.end };
  if (mode === 'end') return { start: r.start, end: r1(clamp(v, r.start + MIN_LEN, duration)) };
  const len = r.end - r.start;
  const start = r1(clamp(r.start + v, 0, duration - len));
  return { start, end: r1(start + len) };
}

const STEP: Record<string, number> = { ArrowRight: 0.1, ArrowLeft: -0.1, ArrowUp: 0.1, ArrowDown: -0.1, PageUp: 10, PageDown: -10 };
/** 키보드로 손잡이 옮기기(←→ 0.1초, Shift+←→ 1초, PageUp/Down 10초, Home/End 끝까지). 모르는 키면 null. */
export function nudge(r: Range, which: 'start' | 'end', key: string, shift: boolean, duration: number): Range | null {
  const cur = which === 'start' ? r.start : r.end;
  let to: number;
  if (key === 'Home') to = 0;
  else if (key === 'End') to = duration;
  else if (key in STEP) to = cur + (Math.abs(STEP[key]) < 1 && shift ? Math.sign(STEP[key]) : STEP[key]);
  else return null;
  return dragRange(r, which, to, duration);
}
