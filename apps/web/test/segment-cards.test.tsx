// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Segment } from '@cutlab/core';
import { SegmentList } from '../src/editor/SegmentList';

afterEach(cleanup);
const segs: Segment[] = [
  { id: 's1', type: 'narrate', src: [4, 21], narration: '첫 내레이션', caption: 'auto' },
  { id: 's2', type: 'dialogue', src: [65, 75.5] },
];
const show = (mode: 'media' | 'audio' | 'captions', onChange = vi.fn()) =>
  render(<SegmentList mode={mode} segments={segs} onChange={onChange} onSeek={() => undefined} outputStart={() => 0} />);

describe('clip cards by tab', () => {
  it('shows times as minutes:seconds in every tab', () => {
    show('audio');
    expect(screen.getByRole('button', { name: /0:04\.0 – 0:21\.0 · 17\.0초/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /1:05\.0 – 1:15\.5 · 10\.5초/ })).toBeTruthy();
  });
  it('media: type, start/end and delete only', () => {
    const onChange = vi.fn();
    show('media', onChange);
    expect(screen.getAllByLabelText('구간 유형')).toHaveLength(2);
    expect(screen.queryByLabelText('내레이션')).toBeNull();
    expect(screen.queryByLabelText('대사 자막')).toBeNull();
    const end = screen.getAllByLabelText('끝')[1] as HTMLInputElement;
    expect(end.value).toBe('1:15.5');
    fireEvent.change(end, { target: { value: '1:20' } });
    fireEvent.blur(end);
    expect(onChange.mock.calls.at(-1)![0][1].src).toEqual([65, 80]);
    fireEvent.change(end, { target: { value: '엉뚱' } });
    fireEvent.blur(end);
    expect(end.value).toBe('1:15.5');
    expect(screen.getByRole('button', { name: '+ 구간 추가' })).toBeTruthy();
  });
  it('audio: narration script and voice switch only', () => {
    show('audio');
    expect(screen.getByLabelText('내레이션')).toBeTruthy();
    expect(screen.getByText(/음성 없이 자막만/)).toBeTruthy();
    expect(screen.getByText('원본 대사 소리가 그대로 나와요.')).toBeTruthy();
    expect(screen.queryByLabelText('구간 유형')).toBeNull();
    expect(screen.queryByLabelText('대사 자막')).toBeNull();
    expect(screen.queryByRole('button', { name: '+ 구간 추가' })).toBeNull();
  });
  it('captions: subtitle text only', () => {
    const onChange = vi.fn();
    show('captions', onChange);
    expect(screen.getByLabelText('대사 자막')).toBeTruthy();
    const narr = screen.getByLabelText('내레이션 자막') as HTMLInputElement;
    expect(narr.value).toBe('');
    expect(screen.getByText('내레이션: 첫 내레이션')).toBeTruthy();
    expect(screen.queryByLabelText('내레이션')).toBeNull();
    expect(screen.queryByLabelText('구간 유형')).toBeNull();
    fireEvent.change(narr, { target: { value: '짧게 바꾼 자막' } });
    expect(onChange.mock.calls.at(-1)![0][0].caption).toBe('짧게 바꾼 자막');
  });
});
