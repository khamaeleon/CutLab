import React, { useRef } from 'react';
import { BACKGROUNDS, LAYOUT_BASE, LAYOUT_LIMITS, layoutY, type FormatId, type Layout } from '@cutlab/core';

type Part = 'title' | 'subtitle' | 'bottom' | 'video';
type DyKey = 'titleDy' | 'subtitleDy' | 'bottomDy' | 'videoDy';
const KEY: Record<Part, DyKey> = { title: 'titleDy', subtitle: 'subtitleDy', bottom: 'bottomDy', video: 'videoDy' };
const LABEL: Record<Part, string> = { title: '상단 제목 위치', subtitle: '자막 위치', bottom: '하단 제목 위치', video: '영상 위치' };
const H = 1920;

/** 9:16 화면 모형에서 상단 제목·자막·하단 제목을 위아래로 끌어 위치를 정한다(↑↓ 10px, Shift 50px). */
export const LayoutMock: React.FC<{
  format: FormatId;
  layout?: Layout;
  onChange: (l: Layout | undefined) => void;
  title: [string, string];
  bottom: string;
  cover?: React.ReactNode;
  width?: number;
}> = ({ format, layout = {}, onChange, title, bottom, cover, width = 260 }) => {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ part: Part; y0: number; d0: number } | null>(null);
  const y = layoutY(format, layout);
  const base = LAYOUT_BASE[format];
  const scale = (width * (16 / 9)) / H;
  const limits = (part: Part): readonly [number, number] => (part === 'video' ? [0, 1920 - base.videoH] : LAYOUT_LIMITS[part]);
  const yOf = (part: Part) => (part === 'title' ? y.titleY : part === 'subtitle' ? y.subtitleY : part === 'video' ? y.videoY : y.bottomY ?? 0);
  const set = (part: Part, dy: number) => {
    const lim = limits(part);
    const b = part === 'title' ? base.titleY : part === 'subtitle' ? base.subtitleY : part === 'video' ? base.videoY : base.bottomY ?? 0;
    const clamped = Math.round(Math.min(lim[1], Math.max(lim[0], b + dy)) - b);
    const next: Layout = { ...layout, [KEY[part]]: clamped };
    if (!clamped) delete next[KEY[part]];
    onChange(Object.keys(next).length ? next : undefined);
  };
  const setBg = (bg: string | undefined) => {
    const next: Layout = { ...layout };
    if (bg && bg.toLowerCase() !== base.background) next.background = bg;
    else delete next.background;
    onChange(Object.keys(next).length ? next : undefined);
  };
  const bg = layout.background ?? base.background ?? '#2a0a10';
  const cur = (part: Part) => layout[KEY[part]] ?? 0;
  const handlers = (part: Part) => ({
    role: 'slider' as const,
    tabIndex: 0,
    'aria-label': LABEL[part],
    'aria-valuemin': limits(part)[0],
    'aria-valuemax': limits(part)[1],
    'aria-valuenow': yOf(part),
    onKeyDown: (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 50 : 10;
      if (e.key === 'ArrowUp') set(part, cur(part) - step);
      else if (e.key === 'ArrowDown') set(part, cur(part) + step);
      else return;
      e.preventDefault();
    },
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      drag.current = { part, y0: e.clientY, d0: cur(part) };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const g = drag.current;
      if (!g || g.part !== part) return;
      set(part, g.d0 + (e.clientY - g.y0) / scale);
    },
    onPointerUp: () => (drag.current = null),
    onPointerCancel: () => (drag.current = null),
  });
  const top = (v: number) => v * scale;
  return (
    <div className="layout-wrap" style={{ width }}>
    <div
      className={`layout-mock ${format}`}
      ref={box}
      style={{ width, height: width * (16 / 9), background: layout.background || base.background ? bg : 'radial-gradient(ellipse 120% 40% at 50% 0%, #7a1420 0%, #2a0a10 55%, #0b0507 80%)' }}
    >
      <div className={`lm-video ${format}`} style={{ top: top(y.videoY), height: top(y.videoH) }} {...handlers('video')}>
        {cover}
        <span className="lm-video-label">영상</span>
      </div>
      <div className="lm-part lm-title" style={{ top: top(y.titleY) }} {...handlers('title')}>
        <span>{title[0] || '제목 첫 줄'}</span>
        <span className="accent">{(title[1] || '둘째 줄').replace(/[[\]]/g, '')}</span>
      </div>
      <div className="lm-part lm-sub" style={{ top: top(y.subtitleY) }} {...handlers('subtitle')}>
        <span>자막이 여기에 나와요</span>
      </div>
      {y.bottomY !== null ? (
        <div className="lm-part lm-bottom" style={{ top: top(y.bottomY) }} {...handlers('bottom')}>
          <span>{bottom || '작품명'}</span>
        </div>
      ) : null}
    </div>
    <div className="lm-bg" role="radiogroup" aria-label="배경색">
      <label className={!layout.background ? 'on' : ''} title={format === 'movie-message' ? '기본(극장풍)' : '기본'}>
        <input type="radio" name={`bg-${format}`} aria-label="배경색 기본" checked={!layout.background} onChange={() => setBg(undefined)} />
        <span className="sw default" />
      </label>
      {BACKGROUNDS.map((b) => (
        <label key={b.id} className={layout.background?.toLowerCase() === b.id ? 'on' : ''} title={b.label}>
          <input type="radio" name={`bg-${format}`} aria-label={`배경색 ${b.label}`} checked={layout.background?.toLowerCase() === b.id} onChange={() => setBg(b.id)} />
          <span className="sw" style={{ background: b.id }} />
        </label>
      ))}
      <label className="custom" title="직접 고르기">
        <input type="color" aria-label="배경색 직접 고르기" value={/^#[0-9a-f]{6}$/i.test(bg) ? bg : '#000000'} onChange={(e) => setBg(e.target.value)} />
      </label>
    </div>
    </div>
  );
};
