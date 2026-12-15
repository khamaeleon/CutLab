import React, { useRef } from 'react';
import { LAYOUT_BASE, LAYOUT_LIMITS, layoutY, type FormatId, type Layout, fontWeight, parseRich } from '@cutlab/core';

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
  /** 보여 주기만(끌기·키보드 조절 없음) */
  readOnly?: boolean;
  /** 영상 칸 위에 얹을 것(재생 버튼 등) */
  overlay?: React.ReactNode;
}> = ({ format, layout = {}, onChange, title, bottom, cover, width = 260, readOnly, overlay }) => {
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
  const bg = layout.background ?? base.background ?? '#2a0a10';
  const cur = (part: Part) => layout[KEY[part]] ?? 0;
  const handlers = (part: Part) => (readOnly ? { 'data-part': part } : {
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
  }) as React.HTMLAttributes<HTMLDivElement>;
  const top = (v: number) => v * scale;
  return (
    <div className="layout-wrap" style={{ width }}>
    <div
      className={`layout-mock ${format} ${readOnly ? 'readonly' : ''}`}
      ref={box}
      style={{ width, height: width * (16 / 9), background: layout.background || base.background ? bg : 'radial-gradient(ellipse 120% 40% at 50% 0%, #7a1420 0%, #2a0a10 55%, #0b0507 80%)' }}
    >
      <div className={`lm-video ${format}`} style={{ top: top(y.videoY), height: top(y.videoH) }} {...handlers('video')}>
        {cover}
        {readOnly ? null : <span className="lm-video-label">영상</span>}
      </div>
      {overlay ? (
        // 휴대폰 화면 맨 아래에, 제목·자막보다 위에 그린다(재생바 등)
        <div className="lm-chrome">{overlay}</div>
      ) : null}
      <div className="lm-part lm-title" style={{ top: top(y.titleY) }} {...handlers('title')}>
        <span style={{ fontSize: `${Math.max(12, y.titleSize * scale)}px` }}>
          {parseRich(title[0] || '제목 첫 줄').map((p, i) => p.hl ? (
            <span key={i} className="accent" style={{ color: y.accentColor, fontFamily: y.accentFont, fontWeight: fontWeight(y.accentFont), fontSize: `${y.accentScale * 100}%` }}>{p.text}</span>
          ) : (
            <span key={i} style={{ color: y.titleColor, fontFamily: y.titleFont, fontWeight: fontWeight(y.titleFont), fontSize: 'inherit' }}>{p.text}</span>
          ))}
        </span>
        <span style={{ fontSize: `${Math.max(12, y.titleSize * scale)}px` }}>
          {parseRich(format === 'movie-message' && title[1] && !title[1].includes('[') ? `[${title[1]}]` : title[1] || '[강조] 둘째 줄').map((p, i) => p.hl ? (
            <span key={i} className="accent" style={{ color: y.accentColor, fontFamily: y.accentFont, fontWeight: fontWeight(y.accentFont), fontSize: `${y.accentScale * 100}%` }}>{p.text}</span>
          ) : (
            <span key={i} style={{ color: y.titleColor, fontFamily: y.titleFont, fontWeight: fontWeight(y.titleFont), fontSize: 'inherit' }}>{p.text}</span>
          ))}
        </span>

      </div>
      <div className="lm-part lm-sub" style={{ top: top(y.subtitleY) }} {...handlers('subtitle')}>
        <span style={{ color: y.subtitleColor, fontFamily: y.narrationFont, fontWeight: fontWeight(y.narrationFont), fontSize: `${Math.max(10, y.narrationSize * scale)}px` }}>자막이 여기에 나와요</span>
        <span className="lm-dialogue" style={{ color: y.dialogueColor, fontFamily: y.subtitleFont, fontWeight: fontWeight(y.subtitleFont), fontSize: `${Math.max(9, y.subtitleSize * scale * 0.8)}px` }}>대사 자막은 이렇게</span>
      </div>
      {y.bottomY !== null ? (
        <div className="lm-part lm-bottom" style={{ top: top(y.bottomY) }} {...handlers('bottom')}>
          <span style={{ color: y.bottomColor, fontFamily: y.bottomFont, fontWeight: fontWeight(y.bottomFont), fontSize: `${Math.max(10, y.bottomSize * scale)}px` }}>{bottom || '작품명'}</span>
        </div>
      ) : null}
    </div>
    </div>
  );
};
