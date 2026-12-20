import { expect, it } from 'vitest';
import { cutSpeech, refineWindows, snapToShots, snapToSpeech, type Segment } from '../src';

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

it('다른 구간과 겹치지 않게, 한쪽으로 6초까지만 늘리고, 그 안에 말이 다 안 들어가면 그 말 앞에서 끊는다', () => {
  const lines = [
    { start: 9, end: 12, text: '앞 장면과 겹치는 말' },
    { start: 19, end: 40, text: '아주 긴 말' },
    { start: 50, end: 52, text: '사이' },
  ];
  const out = snapToSpeech([d('a', 0, 10), d('b', 10.5, 20), d('c', 45, 49)], lines, 100);
  expect(out[0].src).toEqual([0, 8.8]); // 뒤 구간(10.5) 앞까지는 말(9~12)이 다 안 들어가서 그 말 앞에서
  expect(out[1].src).toEqual([8.8, 18.8]); // 앞 장면이 놓은 말은 이 장면 시작에 다 넣고, 21초짜리 말은 6초 한도에 안 들어가 그 앞에서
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
  // 이어지는 말이 한도(6초) 밖이면 걸친 말까지만(말과 말 사이에서 끝남)
  const [t] = snapToSpeech([d('t', 941.4, 951.8)], [lines[0], { start: 952, end: 960, text: '아주 긴 말' }], 3000);
  expect(t.src).toEqual([941.4, 952]);
  // 걸친 말조차 한도 밖이면 말 가운데서 자르지 않고 그 말이 시작되기 전에서 끊는다
  const [v] = snapToSpeech([d('v', 941.4, 951.8)], [{ start: 948.18, end: 959, text: '아주 아주 긴 말' }], 3000);
  expect(v.src).toEqual([941.4, 947.98]);
  // 그렇게 끊으면 장면이 너무 짧아지면(1.5초 미만) 한도까지 늘리는 것으로 물러선다
  const [u] = snapToSpeech([d('u', 947.5, 951.8)], [{ start: 948.18, end: 959, text: '아주 아주 긴 말' }], 3000);
  expect(u.src).toEqual([947.5, 957.8]);
});

it('장면 끝·시작에 다른 화면이 0.5초도 안 되게 비치면 원본 화면 전환 시각으로 맞춘다', () => {
  const lines = [
    { start: 673.6, end: 675.2, text: '교권보호국' },
    { start: 807.64, end: 810.64, text: '어른이 애들을 무서워하면요' },
  ];
  const n: Segment = { id: 'n', type: 'narrate', src: [2514, 2521], narration: '…', caption: 'auto' };
  const out = snapToShots([d('a', 665.9, 675.3), d('h', 807.8, 815), n], [675.1, 808.03, 2514.37], lines);
  expect(out[0].src).toEqual([665.9, 675.1]); // 말꼬리 0.1초만 잘려 전환 시각으로(0.15초까지만 허용)
  expect(out[1].src).toEqual([807.8, 815]); // 맞추면 첫 음절이 잘려 그대로
  expect(out[2].src).toEqual([2514.37, 2521]); // 내레이션 장면은 원음 대사를 따지지 않음
  // 원본에서 바로 이어지는 장면끼리 맞닿은 경계는 같은 화면이 이어지니 그대로
  const joined = snapToShots([{ ...n, src: [571.5, 577.5] }, d('b', 577.5, 582)], [577.13], []);
  expect(joined.map((s) => s.src)).toEqual([[571.5, 577.5], [577.5, 582]]);
});

it('다시 받아 적을 범위는 대사 장면 앞뒤 6초, 다른 장면과 겹치지 않고 대사 장면 사이 틈은 반씩 나눈다', () => {
  const n: Segment = { id: 'n', type: 'narrate', src: [571.5, 577.5], narration: '…', caption: 'auto' };
  const w = refineWindows([n, d('a', 577.5, 582), d('b', 585, 590), d('c', 665.9, 673.3)], 3000);
  expect(w).toEqual([[577.5, 583.5], [583.5, 596], [659.9, 679.3]]);
});

it('정확히 다시 받아 적은 시각으로 맞추면 「안 되죠」까지 들어가고, 다음 화면 전환에서 끊는다(제1화 40초)', () => {
  // 장면만 받아 적은 실제 시각(한 번에 받아 적은 결과는 「…치면 안 되죠」가 586.5초에 끝난다고 0.5초 일찍 적었다)
  const lines = [
    { start: 580.44, end: 582.32, text: '나 오늘 이 학교로 발령 받았는데.' },
    { start: 584.58, end: 585.7, text: '아, 선생님이셨구나.' },
    { start: 585.96, end: 586.94, text: '선생님 학생을 치면 안 되죠.' },
    { start: 587.54, end: 588.64, text: '야, 찍어.' },
  ];
  const [s] = snapToShots(snapToSpeech([d('s', 577.5, 586.5)], lines, 3000), [577.13, 580.13, 583, 587.07, 589.97], lines);
  expect(s.src).toEqual([577.5, 587.07]);
});

it('시작 쪽도 한도 안에 말이 다 안 들어가면 그 말이 끝난 뒤에서 시작하고, 검수로 남은 말 자름을 찾는다', () => {
  const lines = [{ start: 90, end: 101, text: '아주 긴 앞말.' }, { start: 101.5, end: 104, text: '본론.' }];
  const [s] = snapToSpeech([d('s', 100, 110)], lines, 3000);
  expect(s.src).toEqual([101.3, 110]); // 90초부터는 6초 한도 밖이라 앞말이 끝난 뒤(101 + 0.3)부터
  expect(cutSpeech([d('x', 0, 5), d('y', 100, 110)], lines)).toEqual([{ segment: 'y', at: 5, text: '아주 긴 앞말.' }]);
  expect(cutSpeech([s], lines)).toEqual([]);
});

it('문장부호 없이 받아 적혀도 걸친 말은 반드시 넣는다(제1화 「발령 받았는데」)', () => {
  const lines = [
    { start: 577.2, end: 579.82, text: '당신 뭐야?' },
    { start: 580.6, end: 582.12, text: '나 오늘 이 학교로 발령 받았는데' },
    { start: 584.0, end: 585.2, text: '아 선생님이셨구나' },
    { start: 585.76, end: 587.02, text: '선생님 학생을 치면 안되죠' },
    { start: 587.02, end: 588.3, text: '야 찍어' },
  ];
  const [s] = snapToSpeech([d('s', 577.5, 582)], lines, 3000);
  expect(s.src).toEqual([577, 582.42]); // 앞은 「당신 뭐야?」(577.2~) 시작 전부터, 끝은 다음 말(584)과 1.9초 떨어져 있어 한 문장으로 잇지 않는다
});
