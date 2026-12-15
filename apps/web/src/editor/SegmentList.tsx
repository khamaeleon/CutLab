import React, { useEffect, useRef } from 'react';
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
}> = ({ segments, selectedId, onSelect, onChange, onSeek, outputStart, narrationMode }) => {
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

  return (
    <section className="card segments" ref={box}>
      <h3>구간</h3>
      {segments.map((s, i) => (
        <div key={s.id} data-seg={s.id} className={`seg ${s.type} ${selectedId === s.id ? 'selected' : ''}`} onClick={() => onSelect?.(s.id)}>
          <div className="seg-head">
            <button type="button" className="badge" onClick={() => { onSelect?.(s.id); onSeek(outputStart(i)); }} title="미리보기에서 이 구간으로 이동">
              {TYPE_LABEL[s.type]} · {segmentDuration(s).toFixed(1)}초
            </button>
            <select aria-label="구간 유형" value={s.type} onChange={(e) => changeType(i, e.target.value as Segment['type'])}>
              <option value="narrate">내레이션</option>
              <option value="dialogue">원본 대사</option>
              <option value="freeze">정지</option>
            </select>
            {s.type === 'freeze' ? (
              <>
                <label>시점 <input type="number" step="0.1" value={s.src} onChange={(e) => update(i, { ...s, src: num(e.target.value) })} /></label>
                <label>길이 <input type="number" step="0.1" value={s.dur} onChange={(e) => update(i, { ...s, dur: num(e.target.value) })} /></label>
              </>
            ) : (
              <>
                <label>시작 <input type="number" step="0.1" value={s.src[0]} onChange={(e) => update(i, { ...s, src: [num(e.target.value), s.src[1]] })} /></label>
                <label>끝 <input type="number" step="0.1" value={s.src[1]} onChange={(e) => update(i, { ...s, src: [s.src[0], num(e.target.value)] })} /></label>
              </>
            )}
            <button type="button" className="ghost" onClick={() => remove(i)} aria-label="구간 삭제">✕</button>
          </div>
          {s.type !== 'dialogue' ? (
            <><textarea
              aria-label="내레이션"
              rows={2}
              value={s.narration ?? ''}
              onChange={(e) => update(i, { ...s, narration: e.target.value })}
            /><label><input type="checkbox" checked={narrationMode === 'caption' || !!s.narrationMuted} disabled={narrationMode === 'caption'} onChange={(e) => update(i, { ...s, narrationMuted: e.target.checked })} /> 이 구간은 음성 없이 자막만</label></>
          ) : (
            <input
              aria-label="대사 자막"
              placeholder="비우면 인식된 대사가 자막으로 나와요 (외국어는 번역을 적어 주세요)"
              value={s.caption ?? ''}
              onChange={(e) => update(i, { ...s, caption: e.target.value || undefined })}
            />
          )}
        </div>
      ))}
      <button type="button" className="ghost add" onClick={add}>+ 구간 추가</button>
    </section>
  );
};
