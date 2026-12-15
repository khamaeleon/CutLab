// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TemplateCard } from '../src/new/LayoutTemplates';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

describe('TemplateCard', () => {
  it('picks a saved layout from a select box and applies it', async () => {
    let saved: any[] = [{ id: 'a', name: '남색 배경', layout: { background: '#0b1f3a' } }, { id: 'b', name: '자막 위로', layout: { subtitleDy: -200 } }];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') saved = JSON.parse(String(init.body)).layoutTemplates;
      return json({ layoutTemplates: saved });
    }));
    const onApply = vi.fn();
    render(<TemplateCard layout={{ titleDy: 10 }} onApply={onApply} />);
    expect(screen.getByRole('heading', { name: '템플릿 선택' })).toBeTruthy();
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
    render(<TemplateCard onApply={() => undefined} />);
    expect(await screen.findByText(/아직 저장한 템플릿이 없어요/)).toBeTruthy();
    expect(screen.queryByLabelText('저장한 화면 구성')).toBeNull();
  });
});
