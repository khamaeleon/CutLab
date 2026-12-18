import { expect, it } from 'vitest';
import { dropHallucinations, isHallucinatedText } from '../src';

it('점자로 둘러싸인 문구·흔히 지어내는 문구를 대사로 보지 않는다', () => {
  expect(isHallucinatedText('⠁무언의 모습을 갈라 비추기⠁')).toBe(true);
  expect(isHallucinatedText('시청해 주셔서 감사합니다')).toBe(true);
  expect(isHallucinatedText('어른한텐 반말하지 않는다')).toBe(false);
  expect(isHallucinatedText('아')).toBe(true);
  expect(isHallucinatedText('으...')).toBe(true);
  expect(isHallucinatedText('아이고')).toBe(false);
  expect(isHallucinatedText('앉아!')).toBe(false);
});

it('같은 문장이 4초 넘게 3번 넘게 되풀이되면 빼고, 짧은 외침의 반복은 남긴다', () => {
  const u = [
    { start: 494.4, end: 496.8, text: '어른한텐 반말하지 않는다' },
    ...[600, 630, 660].map((s) => ({ start: s, end: s + 5, text: '조용한 교실' })),
    ...[961, 966, 971].map((s) => ({ start: s, end: s + 1, text: '앉아!' })),
  ];
  expect(dropHallucinations(u).map((x) => x.text)).toEqual(['어른한텐 반말하지 않는다', '앉아!', '앉아!', '앉아!']);
});
