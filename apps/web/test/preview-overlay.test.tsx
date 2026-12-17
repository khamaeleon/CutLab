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
  it('moves the accent title and narration subtitles apart from title and dialogue', () => {
    const onChange = vi.fn();
    const { container } = render(<PreviewLayoutOverlay format="story-recap" preset="reference-story" layout={{ titleDy: 20 }} onChange={onChange} />);
    const accent = screen.getByRole('slider', { name: '강조 제목 위치' });
    // 강조 제목은 제목 1줄 바로 아래(160+20 + 92*1.22)에 있다
    expect(accent.getAttribute('aria-valuenow')).toBe(String(180 + Math.round(92 * 1.22)));
    fireEvent.keyDown(accent, { key: 'ArrowDown' });
    expect(onChange).toHaveBeenLastCalledWith({ titleDy: 20, accentDy: 10 });
    const narration = screen.getByRole('slider', { name: '내레이션 자막 위치' });
    expect(narration.getAttribute('aria-valuenow')).toBe('1240');
    fireEvent.keyDown(narration, { key: 'ArrowUp', shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith({ titleDy: 20, narrationDy: -50 });
    // 같은 자리의 대사·내레이션 칸은 좌우로 나뉘어 둘 다 잡을 수 있다
    expect(container.querySelector('.plo-part.left')?.getAttribute('aria-label')).toBe('자막 위치');
    expect(container.querySelector('.plo-part.right')?.getAttribute('aria-label')).toBe('내레이션 자막 위치');
  });
});
