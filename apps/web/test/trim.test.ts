import { describe, expect, it } from 'vitest';
import { dragRange, nudge, secAt } from '../src/new/trim';

describe('trim helpers', () => {
  it('turns a pointer position into seconds within the track', () => {
    expect(secAt(150, 100, 200, 60)).toBe(15);
    expect(secAt(50, 100, 200, 60)).toBe(0);
    expect(secAt(999, 100, 200, 60)).toBe(60);
  });
  it('drags each handle without crossing the other (min 1s)', () => {
    expect(dragRange({ start: 10, end: 20 }, 'start', 5, 60)).toEqual({ start: 5, end: 20 });
    expect(dragRange({ start: 10, end: 20 }, 'start', 25, 60)).toEqual({ start: 19, end: 20 });
    expect(dragRange({ start: 10, end: 20 }, 'end', 8, 60)).toEqual({ start: 10, end: 11 });
    expect(dragRange({ start: 10, end: 20 }, 'end', 99, 60)).toEqual({ start: 10, end: 60 });
  });
  it('moves the whole range and keeps it inside the video', () => {
    expect(dragRange({ start: 10, end: 20 }, 'move', 5, 60)).toEqual({ start: 15, end: 25 });
    expect(dragRange({ start: 10, end: 20 }, 'move', 100, 60)).toEqual({ start: 50, end: 60 });
    expect(dragRange({ start: 10, end: 20 }, 'move', -100, 60)).toEqual({ start: 0, end: 10 });
  });
  it('nudges with the keyboard', () => {
    expect(nudge({ start: 10, end: 20 }, 'start', 'ArrowRight', false, 60)).toEqual({ start: 10.1, end: 20 });
    expect(nudge({ start: 10, end: 20 }, 'end', 'ArrowLeft', true, 60)).toEqual({ start: 10, end: 19 });
    expect(nudge({ start: 10, end: 20 }, 'end', 'PageUp', false, 60)).toEqual({ start: 10, end: 30 });
    expect(nudge({ start: 10, end: 20 }, 'start', 'Home', false, 60)).toEqual({ start: 0, end: 20 });
    expect(nudge({ start: 10, end: 20 }, 'end', 'End', false, 60)).toEqual({ start: 10, end: 60 });
    expect(nudge({ start: 10, end: 20 }, 'end', 'x', false, 60)).toBeNull();
  });
});
