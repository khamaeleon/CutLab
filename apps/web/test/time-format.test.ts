import { describe, expect, it } from 'vitest';
import { formatClock, parseClock } from '../src/editor/time';

describe('clock format', () => {
  it('shows seconds as minutes:seconds with one decimal', () => {
    expect(formatClock(0)).toBe('0:00.0');
    expect(formatClock(4)).toBe('0:04.0');
    expect(formatClock(75.25)).toBe('1:15.3');
    expect(formatClock(3599.96)).toBe('60:00.0');
  });
  it('reads minutes:seconds or plain seconds', () => {
    expect(parseClock('1:15.3')).toBe(75.3);
    expect(parseClock('0:04')).toBe(4);
    expect(parseClock('21')).toBe(21);
    expect(parseClock(' 2:05.5 ')).toBe(125.5);
  });
  it('rejects things that are not a time', () => {
    for (const bad of ['', 'abc', '1:75', '-3', '1:2:3']) expect(parseClock(bad)).toBeNull();
  });
});
