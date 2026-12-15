// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PreviewLayoutOverlay } from '../src/editor/PreviewLayoutOverlay';

afterEach(cleanup);
// jsdom에는 PointerEvent가 없어 clientY가 빠진다 → MouseEvent 기반으로 채워 준다
if (!('PointerEvent' in window)) {
  class PE extends MouseEvent {
    pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  (window as any).PointerEvent = PE;
}

describe('moving text in the big preview', () => {
  it('moves the title with the keyboard and drag', () => {
    const onChange = vi.fn();
    render(<PreviewLayoutOverlay format="story-recap" layout={{ titleColor: '#ffffff' }} onChange={onChange} />);
    const title = screen.getByRole('slider', { name: '상단 제목 위치' });
    expect(title.getAttribute('aria-valuenow')).toBe('110');
    fireEvent.keyDown(title, { key: 'ArrowDown', shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith({ titleColor: '#ffffff', titleDy: 50 });
    fireEvent.pointerDown(title, { clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(title, { clientY: 130, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith({ titleColor: '#ffffff', titleDy: 30 });
  });
  it('keeps text on screen and clears the offset when it is back home', () => {
    const onChange = vi.fn();
    render(<PreviewLayoutOverlay format="story-recap" layout={{ subtitleDy: 10 }} onChange={onChange} />);
    const sub = screen.getByRole('slider', { name: '자막 위치' });
    fireEvent.keyDown(sub, { key: 'ArrowUp' });
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    fireEvent.pointerDown(sub, { clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(sub, { clientY: 5000, pointerId: 1 });
    expect(onChange.mock.calls.at(-1)![0].subtitleDy).toBe(380);
  });
  it('follows the reference-story layout and hides parts that are turned off', () => {
    render(<PreviewLayoutOverlay format="story-recap" preset="reference-story" layout={{ showTitle: false }} onChange={() => undefined} />);
    expect(screen.queryByRole('slider', { name: '상단 제목 위치' })).toBeNull();
    expect(screen.queryByRole('slider', { name: '하단 제목 위치' })).toBeNull();
    expect(screen.getByRole('slider', { name: '자막 위치' }).getAttribute('aria-valuenow')).toBe('1240');
    expect(screen.getByRole('slider', { name: '영상 위치' })).toBeTruthy();
  });
});
