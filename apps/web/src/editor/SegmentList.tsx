import React, { useEffect, useRef, useState } from 'react';
import { formatClock, parseClock } from './time';
import { segmentDuration, type NarrationMode, type Segment } from '@cutlab/core';

const TYPE_LABEL = { narrate: '내레이션', dialogue: '원본 대사', freeze: '정지' } as const;
const num = (v: string) => Math.round(Number(v) * 100) / 100;

export const SegmentList: React.FC<{
  segments: Segment[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  onChange: (segments: Segment[]) => void;
  onSeek: (seconds: number) => void;
  outputStart: (index: number) => number;
  narrationMode?: NarrationMode;
  /** 어느 탭에서 보여 주는지: 미디어(유형·시간), 오디오(대본·음성), 자막(자막 글), all(전부) */
  mode?: 'media' | 'audio' | 'captions' | 'all';
}> = ({ segments, selectedId, onSelect, onChange, onSeek, outputStart, narrationMode, mode = 'all' }) => {
  const update = (i: number, seg: Segment) => onChange(segments.map((s, j) => (j === i ? seg : s)));
  const remove = (i: number) => onChange(segments.filter((_, j) => j !== i));
  const changeType = (i: number, type: Segment['type']) => {
    const s = segments[i];
    const start = s.type === 'freeze' ? s.src : s.src[0];
    const end = s.type === 'freeze' ? s.src + s.dur : s.src[1];
    const narration = 'narration' in s && s.narration ? s.narration : '내레이션을 입력하세요';
    const base = { id: s.id, caption: s.caption, effect: s.effect };
    const muted = s.type !== 'dialogue' && s.narrationMuted ? { narrationMuted: true } : {};
    if (type === 'dialogue') update(i, { ...base, type, src: [start, end] });
    else if (type === 'narrate') update(i, { ...base, ...muted, type, src: [start, end], narration, caption: s.caption ?? 'auto' });
    else update(i, { ...base, ...muted, type, src: start, dur: Math.min(6, end - start), narration });
  };
  const add = () => {
    const last = segments.at(-1);
    const start = last ? (last.type === 'freeze' ? last.src : last.src[1]) : 0;
    const id = `s${Math.max(0, ...segments.map((s) => Number(s.id.slice(1)) || 0)) + 1}`;
    onChange([...segments, { id, type: 'narrate', src: [start, start + 5], narration: '새 내레이션', caption: 'auto' }]);
  };

  // 고른 구간이 목록 안에서 보이게 목록만 스크롤한다(오른쪽 칸 전체는 움직이지 않음).
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const list = box.current;
    const el = selectedId && list ? [...list.querySelectorAll<HTMLElement>('[data-seg]')].find((x) => x.dataset.seg === selectedId) : null;
    if (!list || !el || list.scrollHeight <= list.clientHeight) return;
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTo({ top: Math.max(0, top - 8), behavior: 'smooth' });
  }, [selectedId]);

  const showMedia = mode === 'media' || mode === 'all';
  const showAudio = mode === 'audio' || mode === 'all';
  const showCaptions = mode === 'captions' || mode === 'all';

  return (
    <section className="card segments" ref={box}>
      <h3>구간</h3>
      {segments.map((s, i) => {
        const start = s.type === 'freeze' ? s.src : s.src[0];
        const end = s.type === 'freeze' ? s.src + s.dur : s.src[1];
        return (
        <div key={s.id} data-seg={s.id} className={`seg ${s.type} ${selectedId === s.id ? 'selected' : ''}`} onClick={() => onSelect?.(s.id)}>
          <div className="seg-title">
            <span className="seg-tag">#{i + 1} · {TYPE_LABEL[s.type]}</span>
            <button type="button" className="seg-time" onClick={() => { onSelect?.(s.id); onSeek(outputStart(i)); }} title="미리보기에서 이 구간으로 이동">
              {s.type === 'freeze' ? `${formatClock(start)} 정지` : `${formatClock(start)} – ${formatClock(end)}`} · {segmentDuration(s).toFixed(1)}초
            </button>
          </div>
          {showMedia ? (
            <div className="seg-head">
              <select aria-label="구간 유형" value={s.type} onChange={(e) => changeType(i, e.target.value as Segment['type'])}>
                <option value="narrate">내레이션</option>
                <option value="dialogue">원본 대사</option>
                <option value="freeze">정지</option>
              </select>
              {s.type === 'freeze' ? (
                <>
                  <label>시점 <ClockInput label="시점" value={s.src} onChange={(v) => update(i, { ...s, src: v })} /></label>
                  <label>길이 <input aria-label="길이(초)" type="number" step="0.1" min="0.1" value={s.dur} onChange={(e) => update(i, { ...s, dur: num(e.target.value) })} /></label>
                </>
              ) : (
                <>
                  <label>시작 <ClockInput label="시작" value={s.src[0]} onChange={(v) => update(i, { ...s, src: [v, s.src[1]] })} /></label>
                  <label>끝 <ClockInput label="끝" value={s.src[1]} onChange={(v) => update(i, { ...s, src: [s.src[0], v] })} /></label>
                </>
              )}
              <button type="button" className="ghost" onClick={() => remove(i)} aria-label="구간 삭제">✕</button>
            </div>
          ) : null}
          {showAudio ? (
            s.type !== 'dialogue' ? (
              <div className="seg-body">
                <textarea aria-label="내레이션" rows={2} value={s.narration ?? ''} onChange={(e) => update(i, { ...s, narration: e.target.value })} />
                <label className="seg-check"><input type="checkbox" checked={narrationMode === 'caption' || !!s.narrationMuted} disabled={narrationMode === 'caption'} onChange={(e) => update(i, { ...s, narrationMuted: e.target.checked })} /> 이 구간은 음성 없이 자막만</label>
              </div>
            ) : mode === 'audio' ? <p className="seg-note">원본 대사 소리가 그대로 나와요.</p> : null
          ) : null}
          {showCaptions ? (
            s.type === 'dialogue' ? (
              <div className="seg-body">
                <input aria-label="대사 자막" placeholder="비우면 인식된 대사가 자막으로 나와요 (외국어는 번역을 적어 주세요)" value={s.caption ?? ''} onChange={(e) => update(i, { ...s, caption: e.target.value || undefined })} />
              </div>
            ) : mode === 'captions' ? (
              <div className="seg-body">
                <input
                  aria-label="내레이션 자막"
                  placeholder="비우면 내레이션 문장이 그대로 자막으로 나와요"
                  value={s.caption && s.caption !== 'auto' ? s.caption : ''}
                  onChange={(e) => update(i, { ...s, caption: e.target.value || (s.type === 'narrate' ? 'auto' : undefined) } as Segment)}
                />
                {s.narration ? <p className="seg-note">내레이션: {s.narration}</p> : null}
              </div>
            ) : null
          ) : null}
        </div>
        );
      })}
      {showMedia ? <button type="button" className="ghost add" onClick={add}>+ 구간 추가</button> : null}
    </section>
  );
};

/** 분:초로 보여 주고 입력받는 시간 칸. 다 쓰고 나가거나 Enter를 누르면 반영하고, 시간이 아니면 원래 값으로 돌린다. */
export const ClockInput: React.FC<{ label: string; value: number; onChange: (sec: number) => void }> = ({ label, value, onChange }) => {
  const [text, setText] = useState(formatClock(value));
  useEffect(() => setText(formatClock(value)), [value]);
  const commit = () => {
    const v = parseClock(text);
    if (v === null) setText(formatClock(value));
    else if (v !== value) onChange(v);
    else setText(formatClock(value));
  };
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      className="clock-input"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
      title="분:초 (예: 1:05.5)"
    />
  );
};
