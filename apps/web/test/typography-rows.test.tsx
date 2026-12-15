// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('font and size rows', () => {
  it('lists 제목, 강조, 내레이션 자막, 대사 자막, 하단 제목 in order and sets the accent separately', async () => {
    const { TextTypography } = await import('../src/new/ScreenControls');
    const onChange = vi.fn();
    render(<TextTypography format="story-recap" layout={{ titleFont: 'Jua' }} onChange={onChange} />);
    expect(screen.getAllByRole('combobox').map((s) => s.getAttribute('aria-label'))).toEqual(['제목 폰트', '강조 폰트', '내레이션 자막 폰트', '대사 자막 폰트', '하단 제목 폰트']);
    expect((screen.getByLabelText('강조 폰트') as HTMLSelectElement).value).toBe('Jua');
    expect(screen.getByText('100%')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('강조 글자 크기'), { target: { value: '130' } });
    expect(onChange).toHaveBeenLastCalledWith({ titleFont: 'Jua', accentSize: 130 });
    fireEvent.change(screen.getByLabelText('강조 폰트'), { target: { value: 'Gaegu' } });
    expect(onChange).toHaveBeenLastCalledWith({ titleFont: 'Jua', accentFont: 'Gaegu' });
    fireEvent.change(screen.getByLabelText('내레이션 자막 글자 크기'), { target: { value: '80' } });
    expect(onChange).toHaveBeenLastCalledWith({ titleFont: 'Jua', narrationSize: 80 });
  });
});
