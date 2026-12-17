import React, { useEffect, useRef, useState } from 'react';
import { layoutY, type FormatId, type Layout } from '@cutlab/core';

type Part = 'title' | 'accent' | 'subtitle' | 'narration' | 'bottom' | 'video';
type DyKey = 'titleDy' | 'accentDy' | 'subtitleDy' | 'narrationDy' | 'bottomDy' | 'videoDy';
const KEY: Record<Part, DyKey> = { title: 'titleDy', accent: 'accentDy', subtitle: 'subtitleDy', narration: 'narrationDy', bottom: 'bottomDy', video: 'videoDy' };
const LABEL: Record<Part, string> = { title: '상단 제목 위치', accent: '강조 제목 위치', subtitle: '자막 위치', narration: '내레이션 자막 위치', bottom: '하단 제목 위치', video: '영상 위치' };
const NAME: Record<Part, string> = { title: '제목', accent: '강조 제목', subtitle: '대사 자막', narration: '내레이션 자막', bottom: '하단 제목', video: '영상' };
const W = 1080;

/**
 * 편집기 큰 미리보기 위에 얹는 배치 편집 층. 제목·강조 제목·대사 자막·내레이션 자막·하단 제목을 눌러 고르고 위아래로 끌어 옮긴다(↑↓ 10px, Shift 50px).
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
    return part === 'title' ? v.titleY : part === 'accent' ? v.accentY : part === 'subtitle' ? v.subtitleY : part === 'narration' ? v.narrationY : part === 'video' ? v.videoY : v.bottomY ?? 0;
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
  const parts: Array<{ part: Part; top: number; height: number; side?: 'left' | 'right' }> = [
    // 제목 1줄·강조 제목(2줄), 대사 자막·내레이션 자막을 따로 옮긴다. 강조 제목·내레이션은 각각 제목·대사 자막을 따라 움직이고 따로 더 옮길 수 있다.
    ...(layout.showTitle === false ? [] : [
      { part: 'title' as const, top: y.titleY, height: Math.round(y.titleSize * 1.22) },
      { part: 'accent' as const, top: y.accentY, height: y.titleSize * Math.max(1, y.accentScale) * 1.22 },
    ]),
    ...(layout.showSubtitles === false ? [] : [
      { part: 'subtitle' as const, top: y.subtitleY, height: y.subtitleSize * 1.22 * 2 + 8 },
      { part: 'narration' as const, top: y.narrationY, height: y.narrationSize * 1.22 * 2 + 8 },
    ]),
    ...(y.bottomY === null ? [] : [{ part: 'bottom' as const, top: y.bottomY, height: y.bottomSize * 1.3 + 8 }]),
  ];
  // 겹치는 칸(기본으로는 대사·내레이션 자막이 같은 자리)은 좌우로 나눠 둘 다 잡을 수 있게 한다.
  for (const [a, b] of [['title', 'accent'], ['subtitle', 'narration']] as const) {
    const pa = parts.find((p) => p.part === a);
    const pb = parts.find((p) => p.part === b);
    if (pa && pb && pa.top < pb.top + pb.height && pb.top < pa.top + pa.height) { pa.side = 'left'; pb.side = 'right'; }
  }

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
      {parts.map(({ part, top, height, side }) => (
        <div key={part} className={`plo-part ${side ?? ''} ${picked === part ? 'on' : ''}`} style={{ top: px(top), height: px(height) }} {...control(part)}>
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
