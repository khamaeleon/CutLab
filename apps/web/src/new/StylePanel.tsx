import React, { useEffect, useRef, useState } from 'react';
import type { NarrationMode, Style } from '@cutlab/core';
import { voiceSampleUrl, type VoiceOptions } from '../api';

export const NarrationModeControl: React.FC<{ value?: NarrationMode; onChange: (mode: NarrationMode) => void; disabled?: boolean }> = ({ value = 'voice', onChange, disabled }) => (
  <div className="field">
    <span>나레이션 방식</span>
    <div className="style-share-options" role="group" aria-label="나레이션 방식">
      <button type="button" disabled={disabled} className={value === 'voice' ? 'on' : ''} aria-pressed={value === 'voice'} onClick={() => onChange('voice')}>음성 + 자막</button>
      <button type="button" disabled={disabled} className={value === 'caption' ? 'on' : ''} aria-pressed={value === 'caption'} onClick={() => onChange('caption')}>자막만</button>
    </div>
    {value === 'caption' ? <small className="muted">나레이션 음성을 생성하지 않고 대본을 자막으로 표시해요.</small> : null}
  </div>
);

export const StylePanel: React.FC<{ style: Style; options: VoiceOptions | null; onChange: (s: Style) => void; showGeneration?: boolean; narrationControl?: 'select' | 'segmented' }> = ({
  style, options, onChange, showGeneration = true, narrationControl = 'select',
}) => {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!audio.current) return;
    audio.current.pause();
    audio.current.currentTime = 0;
    setPlaying(false);
  }, [style.voice, style.emotion, style.narrationMode]);
  useEffect(() => () => audio.current?.pause(), []);
  const preview = async () => {
    const player = audio.current;
    if (!player || !style.voice) return;
    if (!player.paused) {
      player.pause();
      player.currentTime = 0;
      setPlaying(false);
      return;
    }
    player.src = voiceSampleUrl(style.voice, style.emotion);
    setPlaying(true);
    try {
      await player.play();
    } catch {
      setPlaying(false);
    }
  };
  return (
    <div className="style-grid">
      {showGeneration ? (
        <>
          <NarrationModeControl value={style.narrationMode} onChange={(narrationMode) => onChange({ ...style, narrationMode })} />
          <label className="field">
            <span>해설 시각</span>
            <select aria-label="해설 시각" value={style.perspective} onChange={(e) => onChange({ ...style, perspective: e.target.value as Style['perspective'] })}>
              {(options?.perspectives ?? [{ id: 'auto', label: '자동' }]).map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </label>
          <div className="field">
            <span>나레이션 비중</span>
            {narrationControl === 'segmented' ? (
              <div className="style-share-control">
                <div className="style-share-description">영상에서 나레이션이 차지하는 비율이에요.<br />(나머지는 원본 대사로 구성돼요.)</div>
                <div className="style-share-options" role="group" aria-label="나레이션 비중 설정 방식">
                  <button type="button" className={style.narrationShare === 'auto' ? 'on' : ''} aria-pressed={style.narrationShare === 'auto'} onClick={() => onChange({ ...style, narrationShare: 'auto' })}>자동</button>
                  <button type="button" className={style.narrationShare === 'auto' ? '' : 'on'} aria-pressed={style.narrationShare !== 'auto'} onClick={() => onChange({ ...style, narrationShare: style.narrationShare === 'auto' ? 0.6 : style.narrationShare })}>직접 설정</button>
                </div>
                {style.narrationShare === 'auto' ? null : (
                  <div className="style-share-slider">
                    <div className="row">
                      <input aria-label="나레이션 비중 10~60%" type="range" min="10" max="60" step="1" value={Math.round(style.narrationShare * 100)} onChange={(e) => onChange({ ...style, narrationShare: Number(e.target.value) / 100 })} />
                      <strong>{Math.round(style.narrationShare * 100)}%</strong>
                    </div>
                    <div className="style-share-range"><span>10%</span><span>60%</span></div>
                  </div>
                )}
              </div>
            ) : (
              <select aria-label="나레이션 비중" value={style.narrationShare === 'auto' ? 'auto' : 'custom'} onChange={(e) => onChange({ ...style, narrationShare: e.target.value === 'auto' ? 'auto' : 0.6 })}>
                <option value="auto">자동 (포맷 기본)</option>
                <option value="custom">직접 지정</option>
              </select>
            )}
            {style.narrationShare === 'auto' || narrationControl === 'segmented' ? null : <div className="row">
                <input aria-label="나레이션 비중 10~60%" type="range" min="10" max="60" step="1" value={Math.round(style.narrationShare * 100)} onChange={(e) => onChange({ ...style, narrationShare: Number(e.target.value) / 100 })} />
                <strong>{Math.round(style.narrationShare * 100)}%</strong>
            </div>}
          </div>
        </>
      ) : null}
      {style.narrationMode !== 'caption' ? <label className="field">
        <span>성우</span>
        <div className="row">
          <select aria-label="성우" value={style.voice ?? ''} onChange={(e) => onChange({ ...style, voice: e.target.value || undefined })}>
            <option value="">기본 (포맷별)</option>
            {(options?.voices ?? []).map((v) => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </select>
          <button type="button" className="ghost" onClick={() => void preview()} disabled={!style.voice} aria-label={playing ? '나레이션 미리듣기 중지' : '나레이션 미리듣기'} title="샘플 문장을 들어 봐요(처음 한 번은 몇 초 걸려요)">
            {playing ? '■ 중지' : '▶ 미리듣기'}
          </button>
        </div>
      </label> : null}
      <label className="field">
        <span>감정</span>
        <select aria-label="감정" value={style.emotion} onChange={(e) => onChange({ ...style, emotion: e.target.value as Style['emotion'] })}>
          {(options?.emotions ?? [{ id: 'auto', label: '자동' }]).map((x) => (
            <option key={x.id} value={x.id}>{x.label}</option>
          ))}
        </select>
      </label>
      <audio ref={audio} hidden onEnded={() => setPlaying(false)} onError={() => setPlaying(false)} />
    </div>
  );
};
