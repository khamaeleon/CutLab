// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TrimBar } from '../src/new/TrimBar';
import { ClipList } from '../src/new/ClipList';

const item = (over: object = {}) => ({ id: 'L1', createdAt: '', kind: 'upload', title: 'c', file: 'source.mp4', duration: 100, width: 1, height: 1, status: 'ready', ...over }) as any;
afterEach(cleanup);
// jsdom에는 PointerEvent가 없어 clientX가 빠진다 → MouseEvent 기반으로 채워 준다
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

function setup(range = { start: 20, end: 60 }) {
  const changes: any[] = [];
  const seeks: number[] = [];
  render(<TrimBar item={item()} range={range} playhead={0} onChange={(r) => changes.push(r)} onSeek={(s) => seeks.push(s)} />);
  const track = document.querySelector('.trim-track') as HTMLElement;
  // 트랙: x=0~1000px → 0~100초
  track.getBoundingClientRect = () => ({ left: 0, width: 1000, top: 0, height: 64, right: 1000, bottom: 64, x: 0, y: 0, toJSON: () => '' });
  return { changes, seeks, track };
}

describe('TrimBar pointer handling', () => {
  it('moves a handle by how far the pointer moved, not to where it was grabbed', () => {
    const { changes, track } = setup();
    const start = screen.getByRole('slider', { name: '구간 시작' });
    fireEvent.pointerDown(start, { clientX: 190, pointerId: 1 }); // 손잡이는 경계(200px)보다 10px 바깥
    fireEvent.pointerMove(track, { clientX: 200, pointerId: 1 }); // 10px = 1초 이동
    expect(changes.at(-1)).toEqual({ start: 21, end: 60 });
  });

  it('seeks when the selection is clicked without dragging', () => {
    const { seeks, changes, track } = setup();
    const sel = document.querySelector('.trim-sel') as HTMLElement;
    fireEvent.pointerDown(sel, { clientX: 400, pointerId: 1 });
    fireEvent.pointerUp(track, { clientX: 402, pointerId: 1 });
    expect(seeks.at(-1)).toBe(40.2);
    expect(changes).toEqual([]);
  });

  it('shows no handles until the video length is known', () => {
    render(<TrimBar item={item({ duration: 0, status: 'processing' })} range={{ start: 0, end: 0 }} playhead={0} onChange={() => undefined} onSeek={() => undefined} />);
    expect(screen.queryByRole('slider')).toBeNull();
  });
});

describe('ClipList video', () => {
  it('keeps the same video source while the range changes', () => {
    let clips = [{ libraryId: 'L1', start: 10, end: 50 }];
    const { rerender } = render(<ClipList clips={clips} items={[item()]} onChange={(c) => (clips = c)} />);
    const src = document.querySelector('video')!.getAttribute('src');
    fireEvent.keyDown(screen.getByRole('slider', { name: '구간 시작' }), { key: 'PageUp' });
    rerender(<ClipList clips={clips} items={[item()]} onChange={(c) => (clips = c)} />);
    expect(clips[0].start).toBe(20);
    expect(document.querySelector('video')!.getAttribute('src')).toBe(src);
  });
});
