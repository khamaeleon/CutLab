import { expect, it } from 'vitest';
import { snapToShots, snapToSpeech, type Segment } from '../src';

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

it('문장이 안 끝난 채 쉼 없이 이어지면 그 문장 끝까지 넣는다(6초 한도 안에서)', () => {
  const lines = [
    { start: 948.18, end: 952, text: '반성들 하는 표정이네 근데 얘들아 반성은 머리로 하는' },
    { start: 952, end: 954, text: '몸으로 하는 거야' },
    { start: 954, end: 957, text: '다 같이 엎드려 뻗쳐 볼까?' },
    { start: 957, end: 958, text: '나 딱 셋만 셀 거야' },
  ];
  const [s] = snapToSpeech([d('s', 941.4, 951.8)], lines, 3000);
  expect(s.src).toEqual([941.4, 957]); // 「볼까?」에서 문장이 끝나 「셋만 셀 거야」는 끌고 오지 않는다
  // 한도(6초)를 넘는 문장은 이어 붙이지 않고 잘린 그 말까지만
  const [t] = snapToSpeech([d('t', 941.4, 951.8)], [lines[0], { start: 952, end: 960, text: '아주 긴 말' }], 3000);
  expect(t.src).toEqual([941.4, 952]);
});

it('장면 끝·시작에 다른 화면이 0.5초도 안 되게 비치면 원본 화면 전환 시각으로 맞춘다', () => {
  const lines = [
    { start: 673.6, end: 675.3, text: '교권보호국' },
    { start: 807.64, end: 810.64, text: '어른이 애들을 무서워하면요' },
  ];
  const n: Segment = { id: 'n', type: 'narrate', src: [2514, 2521], narration: '…', caption: 'auto' };
  const out = snapToShots([d('a', 665.9, 675.3), d('h', 807.8, 815), n], [675.1, 808.03, 2514.37], lines);
  expect(out[0].src).toEqual([665.9, 675.1]); // 말꼬리 0.2초만 잘려 전환 시각으로
  expect(out[1].src).toEqual([807.8, 815]); // 맞추면 첫 음절이 잘려 그대로
  expect(out[2].src).toEqual([2514.37, 2521]); // 내레이션 장면은 원음 대사를 따지지 않음
  // 원본에서 바로 이어지는 장면끼리 맞닿은 경계는 같은 화면이 이어지니 그대로
  const joined = snapToShots([{ ...n, src: [571.5, 577.5] }, d('b', 577.5, 582)], [577.13], []);
  expect(joined.map((s) => s.src)).toEqual([[571.5, 577.5], [577.5, 582]]);
});
