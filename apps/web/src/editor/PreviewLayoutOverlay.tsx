import React, { useEffect, useRef, useState } from 'react';
import { layoutY, type FormatId, type Layout } from '@cutlab/core';

type Part = 'title' | 'subtitle' | 'bottom' | 'video';
type DyKey = 'titleDy' | 'subtitleDy' | 'bottomDy' | 'videoDy';
const KEY: Record<Part, DyKey> = { title: 'titleDy', subtitle: 'subtitleDy', bottom: 'bottomDy', video: 'videoDy' };
const LABEL: Record<Part, string> = { title: '상단 제목 위치', subtitle: '자막 위치', bottom: '하단 제목 위치', video: '영상 위치' };
const NAME: Record<Part, string> = { title: '제목', subtitle: '자막', bottom: '하단 제목', video: '영상' };
const W = 1080;

/**
 * 편집기 큰 미리보기 위에 얹는 배치 편집 층. 제목·자막·하단 제목을 눌러 고르고 위아래로 끌어 옮긴다(↑↓ 10px, Shift 50px).
 * 영상은 왼쪽 위 손잡이로 옮긴다(영상 칸을 눌러 재생·멈춤하는 건 그대로).
 */
export const PreviewLayoutOverlay: React.FC<{
  format: FormatId;
  layout?: Layout;
  preset?: 'reference-story';
  onChange: (l: Layout | undefined) => void;
}> = ({ format, layout = {}, preset, onChange }) => {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [picked, setPicked] = useState<Part | null>(null);
  const drag = useRef<{ part: Part; y0: number; d0: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const fit = () => setScale(el.clientWidth > 0 ? el.clientWidth / W : 1);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const y = layoutY(format, layout, preset);
  const yOf = (part: Part, l: Layout = layout) => {
    const v = layoutY(format, l, preset);
    return part === 'title' ? v.titleY : part === 'subtitle' ? v.subtitleY : part === 'video' ? v.videoY : v.bottomY ?? 0;
  };
  const cur = (part: Part) => layout[KEY[part]] ?? 0;
  /** 화면 밖으로 나가지 않게 실제로 놓이는 위치에 맞춰 저장한다. */
  const set = (part: Part, dy: number) => {
    const base = yOf(part, { ...layout, [KEY[part]]: 0 });
    const actual = yOf(part, { ...layout, [KEY[part]]: Math.round(dy) });
    const next: Layout = { ...layout, [KEY[part]]: actual - base };
    if (!next[KEY[part]]) delete next[KEY[part]];
    onChange(Object.keys(next).length ? next : undefined);
  };
  const parts: Array<{ part: Part; top: number; height: number }> = [
    ...(layout.showTitle === false ? [] : [{ part: 'title' as const, top: y.titleY, height: y.titleSize * 1.22 * 2 + 12 }]),
    ...(layout.showSubtitles === false ? [] : [{ part: 'subtitle' as const, top: y.subtitleY, height: y.subtitleSize * 1.22 * 2 + 8 }]),
    ...(y.bottomY === null ? [] : [{ part: 'bottom' as const, top: y.bottomY, height: y.bottomSize * 1.3 + 8 }]),
  ];
  const control = (part: Part) => ({
    role: 'slider' as const,
    tabIndex: 0,
    'aria-label': LABEL[part],
    'aria-valuenow': yOf(part),
    onFocus: () => setPicked(part),
    onKeyDown: (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 50 : 10;
      if (e.key === 'ArrowUp') set(part, cur(part) - step);
      else if (e.key === 'ArrowDown') set(part, cur(part) + step);
      else if (e.key === 'Escape') setPicked(null);
      else return;
      e.preventDefault();
    },
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setPicked(part);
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
  const px = (v: number) => `${v * scale}px`;
  return (
    <div className="preview-layout-overlay" ref={box} aria-label="미리보기에서 배치 바꾸기">
      {parts.map(({ part, top, height }) => (
        <div key={part} className={`plo-part ${picked === part ? 'on' : ''}`} style={{ top: px(top), height: px(height) }} {...control(part)}>
          <span className="plo-tag">{NAME[part]} ↕</span>
        </div>
      ))}
      <div className={`plo-video-handle ${picked === 'video' ? 'on' : ''}`} style={{ top: px(y.videoY + 8) }} {...control('video')}>
        영상 ↕
      </div>
      {picked === 'video' ? <div className="plo-video-frame" style={{ top: px(y.videoY), height: px(y.videoH) }} /> : null}
    </div>
  );
};
