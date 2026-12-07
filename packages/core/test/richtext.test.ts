import { describe, expect, it } from 'vitest';
import { parseRich } from '../src/index';

describe('parseRich', () => {
  it('splits highlighted part', () => {
    expect(parseRich('결국 [배신]한 동생')).toEqual([
      { text: '결국 ', hl: false },
      { text: '배신', hl: true },
      { text: '한 동생', hl: false },
    ]);
  });
  it('treats unmatched bracket as literal', () => {
    expect(parseRich('a [b')).toEqual([{ text: 'a [b', hl: false }]);
  });
});
