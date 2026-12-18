import { expect, it } from 'vitest';
import { snapToSpeech, type Segment } from '../src';

const d = (id: string, a: number, b: number): Segment => ({ id, type: 'dialogue', src: [a, b] });

it('말하는 도중의 시작·끝은 그 말이 다 들어가게 늘리고, 바로 이어지는 다른 말은 끌고 오지 않는다', () => {
  const lines = [
    { start: 2587, end: 2590, text: '대석이한테 왜 그렇게까지 했는데?' },
    { start: 2597, end: 2600, text: '대석이도 죽는 게 무서웠어.' },
    { start: 2600, end: 2602, text: '너만큼.' },
  ];
  const [s] = snapToSpeech([d('s', 2588.9, 2597.8)], lines, 3000);
  expect(s.src).toEqual([2586.8, 2600]); // 「너만큼.」(2600~)은 따로 이어지는 말이라 거기서 멈춘다
  // 붙어 있는 앞 말 안으로는 여유를 넣지 않는다
  const [h] = snapToSpeech([d('h', 807.8, 815)], [{ start: 806.6, end: 807.64, text: '조장선생님' }, { start: 807.64, end: 810.64, text: '어른이 애들을 무서워하면요' }], 3000);
  expect(h.src).toEqual([807.64, 815]);
});

it('다른 구간과 겹치지 않게, 한쪽으로 6초까지만 늘리고, 말 사이에서 끊긴 컷은 그대로 둔다', () => {
  const lines = [
    { start: 9, end: 12, text: '앞 장면과 겹치는 말' },
    { start: 19, end: 40, text: '아주 긴 말' },
    { start: 50, end: 52, text: '사이' },
  ];
  const out = snapToSpeech([d('a', 0, 10), d('b', 10.5, 20), d('c', 45, 49)], lines, 100);
  expect(out[0].src).toEqual([0, 10.5]); // 뒤 구간(10.5) 앞까지만
  expect(out[1].src).toEqual([10.5, 26]); // 6초까지만
  expect(out[2].src).toEqual([45, 49]); // 걸친 말이 없으면 그대로
});

it('내레이션 장면과 지어낸 인식 결과는 건드리지 않는다', () => {
  const n: Segment = { id: 'n', type: 'narrate', src: [5, 10], narration: '…', caption: 'auto' };
  const lines = [{ start: 4, end: 6, text: '말' }, { start: 13, end: 18, text: '⠁무언의 모습을 갈라 비추기⠁' }];
  expect(snapToSpeech([n, d('d', 12, 15)], lines, 100).map((s) => s.src)).toEqual([[5, 10], [12, 15]]);
});
