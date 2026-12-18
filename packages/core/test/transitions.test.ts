import { expect, it } from 'vitest';
import { assignTransitions, type Segment } from '../src';

const d = (id: string, a: number, b: number): Segment => ({ id, type: 'dialogue', src: [a, b] });
const n = (id: string, a: number, b: number): Segment => ({ id, type: 'narrate', src: [a, b], narration: '…', caption: 'auto' });
const kinds = (segs: Segment[]) => segs.map((s) => s.effect?.transition ?? '-');

it('상황에 따라 전환을 고르고, 오프닝 띠 자리·가까운 컷은 비운다', () => {
  const segs = [
    d('hook', 800, 807), // 훅
    n('n1', 300, 308), // 오프닝 띠 자리 → 없음
    d('a', 310, 318), // 내레이션 → 대사: 빛 번짐
    d('b', 318, 324), // 바로 이어짐 → 컷
    d('c', 600, 608), // 시간 점프 → 플래시
    d('d', 610, 615), // 컷
    n('n2', 900, 906), // 대사 → 내레이션: 빛 번짐
    d('e', 906, 912), // 내레이션 → 대사: 6초 뒤라 간격 부족 → 컷
    d('f', 1500, 1508), // 시간 점프 → 플래시
    d('last', 2700, 2708), // 마지막 장면으로 크게 건너뜀 → 줌 블러
  ];
  expect(kinds(assignTransitions(segs, { introBand: true }))).toEqual(['-', '-', 'leak', '-', 'flash', '-', 'leak', '-', 'flash', 'zoom']);
  // 오프닝 띠가 없으면 훅 뒤에도 빛 번짐(다음 전환이 8초 뒤라 그것도 들어간다)
  expect(kinds(assignTransitions(segs)).slice(0, 3)).toEqual(['-', 'leak', 'leak']);
});

it('최대 5개, 다시 돌려도 같은 결과(예전 전환은 지우고 새로 정한다)', () => {
  const segs = Array.from({ length: 12 }, (_, i) => d(`s${i}`, i * 500, i * 500 + 9));
  const once = assignTransitions(segs, { introBand: true });
  expect(once.filter((s) => s.effect?.transition).length).toBe(5);
  expect(kinds(assignTransitions(once, { introBand: true }))).toEqual(kinds(once));
  expect(once[0].effect).toBeUndefined();
});
