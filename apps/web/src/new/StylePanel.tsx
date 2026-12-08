import React, { useRef } from 'react';
import type { NarrationShareChoice, Style } from '@cutlab/core';
import { voiceSampleUrl, type VoiceOptions } from '../api';

const SHARES: Array<{ v: NarrationShareChoice; label: string }> = [
  { v: 'auto', label: '자동 (포맷 기본 60~70%)' },
  { v: 0.6, label: '60% · 대사 많이' },
  { v: 0.7, label: '70%' },
  { v: 0.8, label: '80%' },
  { v: 0.9, label: '90% · 해설 위주' },
];

export const StylePanel: React.FC<{ style: Style; options: VoiceOptions | null; onChange: (s: Style) => void; showGeneration?: boolean }> = ({
  style, options, onChange, showGeneration = true,
}) => {
  const audio = useRef<HTMLAudioElement>(null);
  const preview = () => {
    if (!audio.current || !style.voice) return;
    audio.current.src = voiceSampleUrl(style.voice, style.emotion);
    void audio.current.play();
  };
  return (
    <div className="style-grid">
      {showGeneration ? (
        <>
          <label className="field">
            <span>해설 시각</span>
            <select aria-label="해설 시각" value={style.perspective} onChange={(e) => onChange({ ...style, perspective: e.target.value as Style['perspective'] })}>
              {(options?.perspectives ?? [{ id: 'auto', label: '자동' }]).map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>나레이션 비중</span>
            <select
              aria-label="나레이션 비중"
              value={String(style.narrationShare)}
              onChange={(e) => onChange({ ...style, narrationShare: (e.target.value === 'auto' ? 'auto' : Number(e.target.value)) as NarrationShareChoice })}
            >
              {SHARES.map((s) => (
                <option key={String(s.v)} value={String(s.v)}>{s.label}</option>
              ))}
            </select>
          </label>
        </>
      ) : null}
      <label className="field">
        <span>성우</span>
        <div className="row">
          <select aria-label="성우" value={style.voice ?? ''} onChange={(e) => onChange({ ...style, voice: e.target.value || undefined })}>
            <option value="">기본 (포맷별)</option>
            {(options?.voices ?? []).map((v) => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </select>
          <button type="button" className="ghost" onClick={preview} disabled={!style.voice} title="샘플 문장을 들어 봐요(처음 한 번은 몇 초 걸려요)">
            ▶ 미리듣기
          </button>
        </div>
      </label>
      <label className="field">
        <span>감정</span>
        <select aria-label="감정" value={style.emotion} onChange={(e) => onChange({ ...style, emotion: e.target.value as Style['emotion'] })}>
          {(options?.emotions ?? [{ id: 'auto', label: '자동' }]).map((x) => (
            <option key={x.id} value={x.id}>{x.label}</option>
          ))}
        </select>
      </label>
      <audio ref={audio} hidden />
    </div>
  );
};
