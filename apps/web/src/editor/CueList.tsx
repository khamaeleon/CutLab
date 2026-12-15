import React, { useEffect, useRef } from 'react';
import type { Cue } from '@cutlab/templates/src/fit';
import { ClockInput } from './SegmentList';
import { formatClock } from './time';

/** 자막 구절을 클립 목록처럼 카드로 보여 준다(참고 스타일 편집). 글을 고치고, 추가한 자막은 시간도 바꾸거나 지운다. */
export const CueList: React.FC<{
  cues: Cue[];
  /** 사용자가 고친 자막 id(원래대로 버튼을 보여 줄 때) */
  changed: Record<string, string>;
  /** 사용자가 추가한 자막 id */
  customIds: string[];
  selectedId?: string;
  onSelect: (cue: Cue) => void;
  onText: (id: string, text: string | undefined) => void;
  onTime: (id: string, key: 'start' | 'end', sec: number) => void;
  onDelete: (id: string) => void;
}> = ({ cues, changed, customIds, selectedId, onSelect, onText, onTime, onDelete }) => {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const list = box.current;
    const el = selectedId && list ? [...list.querySelectorAll<HTMLElement>('[data-seg]')].find((x) => x.dataset.seg === selectedId) : null;
    if (!list || !el || list.scrollHeight <= list.clientHeight) return;
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTo({ top: Math.max(0, top - 8), behavior: 'smooth' });
  }, [selectedId]);
  const list = cues.filter((c) => c.id);
  return (
    <section className="card segments cue-list" ref={box}>
      {list.map((c, i) => {
        const id = c.id!;
        const custom = customIds.includes(id);
        return (
          <div key={id} data-seg={id} className={`seg cue ${custom ? 'custom' : ''} ${selectedId === id ? 'selected' : ''}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('input, textarea, button, label')) onSelect(c); }}>
            <div className="seg-title">
              <span className="seg-tag">#{i + 1} · {custom ? '추가한 자막' : '자막'}</span>
              <button type="button" className="seg-time" onClick={() => onSelect(c)} title="미리보기에서 이 자막으로 이동">
                {formatClock(c.start)} – {formatClock(c.end)}
              </button>
            </div>
            <div className="seg-body">
              <textarea aria-label={`자막 ${i + 1} 내용`} rows={2} value={c.text} placeholder="비우면 이 자막을 숨겨요" onChange={(e) => onText(id, e.target.value)} />
              {custom ? (
                <div className="cue-actions">
                  <label>시작 <ClockInput label={`자막 ${i + 1} 시작`} value={c.start} onChange={(v) => onTime(id, 'start', v)} /></label>
                  <label>끝 <ClockInput label={`자막 ${i + 1} 끝`} value={c.end} onChange={(v) => onTime(id, 'end', v)} /></label>
                  <button type="button" className="ghost" aria-label={`자막 ${i + 1} 삭제`} onClick={(e) => { e.stopPropagation(); onDelete(id); }}>✕</button>
                </div>
              ) : id in changed ? (
                <button type="button" className="ghost cue-reset" onClick={(e) => { e.stopPropagation(); onText(id, undefined); }}>원래대로</button>
              ) : null}
            </div>
          </div>
        );
      })}
      {list.length === 0 ? <p className="muted small">자막이 없어요.</p> : null}
    </section>
  );
};
