// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_STYLE, type Style } from '@cutlab/core';
import { StylePanel } from '../src/new/StylePanel';
import type { VoiceOptions } from '../src/api';

afterEach(cleanup);
const opts = (voices: VoiceOptions['voices'], voiceNotice?: string): VoiceOptions => ({ voices, voiceNotice, emotions: [{ id: 'auto', label: '자동' }], perspectives: [] });
const Host: React.FC<{ options: VoiceOptions; initial?: Partial<Style> }> = ({ options, initial }) => {
  const [style, setStyle] = useState<Style>({ ...DEFAULT_STYLE, ...initial });
  return <StylePanel style={style} options={options} onChange={setStyle} showGeneration={false} />;
};

describe('voice picker', () => {
  it('lists only storytelling voices and picks the first one by default', async () => {
    render(<Host options={opts([{ id: 'el:aaaaaaaa1', label: '서연 · 여 · 차분함' }, { id: 'el:bbbbbbbb2', label: '민준 · 남' }])} />);
    const select = screen.getByLabelText('성우') as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe('el:aaaaaaaa1'));
    expect([...select.options].map((o) => o.textContent)).toEqual(['서연 · 여 · 차분함', '민준 · 남']);
    expect(screen.queryByText('기본 (포맷별)')).toBeNull();
  });
  it('keeps an old voice visible for existing projects', () => {
    render(<Host options={opts([{ id: 'el:aaaaaaaa1', label: '서연' }])} initial={{ voice: 'coral' }} />);
    expect((screen.getByLabelText('성우') as HTMLSelectElement).value).toBe('coral');
    expect(screen.getByText('예전 성우 (coral)')).toBeTruthy();
  });
  it('explains how to get voices when the list is empty', () => {
    render(<Host options={opts([], '.env에 ELEVENLABS_API_KEY(sk_로 시작)를 넣으면 줄거리 낭독용 성우 목록이 나와요')} />);
    expect((screen.getByLabelText('성우') as HTMLSelectElement).disabled).toBe(true);
    expect(screen.getByText(/ELEVENLABS_API_KEY/)).toBeTruthy();
  });
});
