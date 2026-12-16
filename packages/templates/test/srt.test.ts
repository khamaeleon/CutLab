import { describe, expect, it } from 'vitest';
import { toSrt } from '../src/srt';

describe('toSrt', () => {
  it('numbers cues, formats times and strips emphasis brackets', () => {
    const srt = toSrt([
      { start: 0, end: 1.5, text: '그는 [배신]을 숨겼다' },
      { start: 1.5, end: 3661.0004, text: '두 번째 줄' },
    ]);
    expect(srt).toBe('1\n00:00:00,000 --> 00:00:01,500\n그는 배신을 숨겼다\n\n2\n00:00:01,500 --> 01:01:01,000\n두 번째 줄\n');
  });

  it('skips empty cues and keeps numbering continuous', () => {
    const srt = toSrt([
      { start: 0, end: 1, text: '  ' },
      { start: 1, end: 2, text: '남는 자막' },
    ]);
    expect(srt).toBe('1\n00:00:01,000 --> 00:00:02,000\n남는 자막\n');
  });
});
