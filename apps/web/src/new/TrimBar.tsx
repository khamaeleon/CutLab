import React, { useRef } from 'react';
import { clock, filmstripUrl, type LibraryItem } from '../api';
import { dragRange, nudge, secAt, type Range } from './trim';

const fmt = (s: number) => `${clock(s)}.${Math.round((s % 1) * 10) % 10}`;

/** CapCut처럼 필름스트립 위에서 양쪽 손잡이를 끌어 구간을 정한다. 가운데를 끌면 구간째 이동, 빈 곳을 누르면 그 위치로 재생 위치 이동. */
export const TrimBar: React.FC<{
  item: LibraryItem;
  range: Range;
  playhead: number;
  onChange: (r: Range) => void;
  onSeek: (sec: number) => void;
}> = ({ item, range, playhead, onChange, onSeek }) => {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: 'start' | 'end' | 'move'; x0: number; r0: Range; moved: boolean } | null>(null);
  const d = Math.max(0.1, item.duration);
  const pct = (s: number) => `${(s / d) * 100}%`;
  const at = (x: number) => {
    const b = track.current!.getBoundingClientRect();
    return secAt(x, b.left, b.width, d);
  };
  const down = (mode: 'start' | 'end' | 'move') => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { mode, x0: e.clientX, r0: range, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || !track.current) return;
    if (!g.moved && Math.abs(e.clientX - g.x0) < 3) return; // 살짝 떨린 건 클릭으로 본다
    g.moved = true;
    // 잡은 위치가 아니라 움직인 만큼만 옮긴다(손잡이가 손가락 아래에 그대로 붙어 있게)
    const delta = ((e.clientX - g.x0) / track.current.getBoundingClientRect().width) * d;
    const next = g.mode === 'move' ? dragRange(g.r0, 'move', delta, d) : dragRange(g.r0, g.mode, g.r0[g.mode] + delta, d);
    onChange(next);
    onSeek(g.mode === 'end' ? next.end : next.start);
  };
  const up = (e: React.PointerEvent) => {
    const g = drag.current;
    drag.current = null;
    // 구간 안을 끌지 않고 눌렀다 떼면 그 위치로 재생 위치 이동
    if (g && g.mode === 'move' && !g.moved) onSeek(at(e.clientX));
  };
  const key = (which: 'start' | 'end') => (e: React.KeyboardEvent) => {
    const n = nudge(range, which, e.key, e.shiftKey, d);
    if (!n) return;
    e.preventDefault();
    onChange(n);
    onSeek(which === 'end' ? n.end : n.start);
  };
  if (!(item.duration > 0)) return <p className="muted small">영상 길이를 확인하는 중이에요. 잠시 뒤 구간을 정할 수 있어요.</p>;
  return (
    <div className="trim">
      <div
        className="trim-track"
        ref={track}
        style={item.status === 'ready' ? { backgroundImage: `url(${filmstripUrl(item.id)})` } : undefined}
        onPointerDown={(e) => onSeek(at(e.clientX))}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div className="trim-dim" style={{ left: 0, width: pct(range.start) }} />
        <div className="trim-dim" style={{ left: pct(range.end), right: 0 }} />
        <div className="trim-sel" style={{ left: pct(range.start), width: pct(range.end - range.start) }} onPointerDown={down('move')}>
          <div
            className="trim-handle left"
            role="slider"
            tabIndex={0}
            aria-label="구간 시작"
            aria-valuemin={0}
            aria-valuemax={Math.max(0, range.end - 1)}
            aria-valuenow={range.start}
            aria-valuetext={fmt(range.start)}
            onPointerDown={down('start')}
            onKeyDown={key('start')}
          />
          <div
            className="trim-handle right"
            role="slider"
            tabIndex={0}
            aria-label="구간 끝"
            aria-valuemin={Math.min(d, range.start + 1)}
            aria-valuemax={d}
            aria-valuenow={range.end}
            aria-valuetext={fmt(range.end)}
            onPointerDown={down('end')}
            onKeyDown={key('end')}
          />
        </div>
        <div className="trim-playhead" style={{ left: pct(Math.min(d, Math.max(0, playhead))) }} />
      </div>
      <div className="trim-times">
        <span>{fmt(range.start)}</span>
        <strong>{fmt(range.end - range.start)} 사용</strong>
        <span>{fmt(range.end)}</span>
      </div>
    </div>
  );
};
