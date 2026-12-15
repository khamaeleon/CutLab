// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CueList } from '../src/editor/CueList';

afterEach(cleanup);
const cues = [
  { id: 's1:0:0', start: 0, end: 2.3, text: '학교를 벗어나고 싶었던 학생' },
  { id: 's1:0:1', start: 2.3, end: 4, text: '고친 자막' },
  { id: 'custom-1', start: 65, end: 67, text: '새 자막' },
];

describe('CueList', () => {
  it('shows every subtitle as a card with a minutes:seconds time', () => {
    const onSelect = vi.fn();
    render(<CueList cues={cues} changed={{ 's1:0:1': '고친 자막' }} customIds={['custom-1']} onSelect={onSelect} onText={() => undefined} onTime={() => undefined} onDelete={() => undefined} />);
    expect(screen.getAllByLabelText(/^자막 \d+ 내용$/)).toHaveLength(3);
    expect(screen.queryByRole('combobox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '1:05.0 – 1:07.0' }));
    expect(onSelect).toHaveBeenCalledWith(cues[2]);
    expect(screen.getByText('#3 · 추가한 자막')).toBeTruthy();
  });
  it('edits text, resets changed ones, and times or deletes added ones', () => {
    const onText = vi.fn(); const onTime = vi.fn(); const onDelete = vi.fn();
    render(<CueList cues={cues} changed={{ 's1:0:1': '고친 자막' }} customIds={['custom-1']} onSelect={() => undefined} onText={onText} onTime={onTime} onDelete={onDelete} />);
    fireEvent.change(screen.getByLabelText('자막 1 내용'), { target: { value: '바꾼 글' } });
    expect(onText).toHaveBeenLastCalledWith('s1:0:0', '바꾼 글');
    expect(screen.getAllByRole('button', { name: '원래대로' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '원래대로' }));
    expect(onText).toHaveBeenLastCalledWith('s1:0:1', undefined);
    const end = screen.getByLabelText('자막 3 끝');
    fireEvent.change(end, { target: { value: '1:08.5' } });
    fireEvent.blur(end);
    expect(onTime).toHaveBeenCalledWith('custom-1', 'end', 68.5);
    fireEvent.click(screen.getByRole('button', { name: '자막 3 삭제' }));
    expect(onDelete).toHaveBeenCalledWith('custom-1');
  });
});
