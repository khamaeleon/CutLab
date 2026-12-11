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
  const drag = useRef<{ mode: 'start' | 'end' | 'move'; x0: number; r0: Range } | null>(null);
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
    drag.current = { mode, x0: e.clientX, r0: range };
  };
  const move = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || !track.current) return;
    const next =
      g.mode === 'move'
        ? dragRange(g.r0, 'move', ((e.clientX - g.x0) / track.current.getBoundingClientRect().width) * d, d)
        : dragRange(g.r0, g.mode, at(e.clientX), d);
    onChange(next);
    onSeek(g.mode === 'end' ? next.end : next.start);
  };
  const up = () => (drag.current = null);
  const key = (which: 'start' | 'end') => (e: React.KeyboardEvent) => {
    const n = nudge(range, which, e.key, e.shiftKey, d);
    if (!n) return;
    e.preventDefault();
    onChange(n);
    onSeek(which === 'end' ? n.end : n.start);
  };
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
            aria-valuemax={range.end}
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
            aria-valuemin={range.start}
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
