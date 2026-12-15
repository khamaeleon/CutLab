// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LayoutTemplates } from '../src/new/LayoutTemplates';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

describe('LayoutTemplates (편집기)', () => {
  it('picks a saved layout from a select box and applies it', async () => {
    let saved: any[] = [{ id: 'a', name: '남색 배경', layout: { background: '#0b1f3a' } }, { id: 'b', name: '자막 위로', layout: { subtitleDy: -200 } }];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') saved = JSON.parse(String(init.body)).layoutTemplates;
      return json({ layoutTemplates: saved });
    }));
    const onApply = vi.fn();
    render(<LayoutTemplates layout={{ titleDy: 10 }} onApply={onApply} />);
    const select = (await screen.findByLabelText('저장한 화면 구성')) as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['템플릿을 골라 주세요 (2개)', '남색 배경', '자막 위로']);
    fireEvent.change(select, { target: { value: 'b' } });
    expect(onApply).toHaveBeenCalledWith({ subtitleDy: -200 });
    vi.stubGlobal('confirm', vi.fn(() => false));
    fireEvent.click(screen.getByRole('button', { name: '자막 위로 삭제' }));
    expect(saved).toHaveLength(2); // 확인을 취소하면 지우지 않는다
    vi.stubGlobal('confirm', vi.fn(() => true));
    fireEvent.click(screen.getByRole('button', { name: '자막 위로 삭제' }));
    await waitFor(() => expect(saved.map((t) => t.id)).toEqual(['a']));
    fireEvent.change(screen.getByLabelText('템플릿 이름'), { target: { value: '내 구성' } });
    fireEvent.click(screen.getByRole('button', { name: '지금 구성 저장' }));
    await waitFor(() => expect(saved.at(-1)).toMatchObject({ name: '내 구성', layout: { titleDy: 10 } }));
    expect(((await screen.findByLabelText('저장한 화면 구성')) as HTMLSelectElement).selectedOptions[0].textContent).toBe('내 구성');
  });
  it('explains when nothing is saved yet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ layoutTemplates: [] })));
    render(<LayoutTemplates onApply={() => undefined} />);
    expect(await screen.findByText(/아직 저장한 템플릿이 없어요/)).toBeTruthy();
    expect(screen.queryByLabelText('저장한 화면 구성')).toBeNull();
  });
});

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
