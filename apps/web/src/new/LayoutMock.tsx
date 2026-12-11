import React, { useRef } from 'react';
import { LAYOUT_BASE, LAYOUT_LIMITS, layoutY, type FormatId, type Layout } from '@cutlab/core';

type Part = 'title' | 'subtitle' | 'bottom';
const KEY: Record<Part, keyof Layout> = { title: 'titleDy', subtitle: 'subtitleDy', bottom: 'bottomDy' };
const LABEL: Record<Part, string> = { title: '상단 제목 위치', subtitle: '자막 위치', bottom: '하단 제목 위치' };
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
  const set = (part: Part, dy: number) => {
    const lim = LAYOUT_LIMITS[part];
    const b = part === 'title' ? base.titleY : part === 'subtitle' ? base.subtitleY : base.bottomY ?? 0;
    const clamped = Math.round(Math.min(lim[1], Math.max(lim[0], b + dy)) - b);
    const next: Layout = { ...layout, [KEY[part]]: clamped };
    if (!clamped) delete next[KEY[part]];
    onChange(Object.keys(next).length ? next : undefined);
  };
  const cur = (part: Part) => layout[KEY[part]] ?? 0;
  const handlers = (part: Part) => ({
    role: 'slider' as const,
    tabIndex: 0,
    'aria-label': LABEL[part],
    'aria-valuemin': LAYOUT_LIMITS[part][0],
    'aria-valuemax': LAYOUT_LIMITS[part][1],
    'aria-valuenow': part === 'title' ? y.titleY : part === 'subtitle' ? y.subtitleY : y.bottomY ?? 0,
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
    <div className="layout-mock" ref={box} style={{ width, height: width * (16 / 9) }}>
      {cover}
      <div className={`lm-video ${format}`} style={format === 'story-recap' ? { top: top(360), height: top(1240) } : { top: top(520), height: top(1080) }} />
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
  );
};
