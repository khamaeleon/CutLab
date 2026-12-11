import React, { useRef } from 'react';
import { coverRect } from '@cutlab/core';

const r2 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;

/** 원본 장면 위에 "보이는 부분" 창을 끌어 영상 칸 안 포커스를 정한다(←→↑↓ 5%). */
export const FocusPicker: React.FC<{
  label: string;
  src?: string;
  time?: number;
  cw: number;
  ch: number;
  W: number;
  H: number;
  focus: [number, number];
  onChange: (f: [number, number]) => void;
  width?: number;
}> = ({ label, src, time = 0, cw, ch, W, H, focus, onChange, width = 260 }) => {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x0: number; y0: number; f0: [number, number] } | null>(null);
  const firstTime = useRef(time);
  const vis = coverRect(cw, ch, W, H).visible;
  const height = Math.round((width * ch) / cw);
  const [fx, fy] = focus;
  const move = (x: number, y: number) => onChange([r2(x), r2(y)]);
  return (
    <div className="focus-picker" ref={box} style={{ width, height }}>
      {src ? <video src={`${src}#t=${firstTime.current}`} muted preload="metadata" playsInline /> : <div className="fp-empty">장면</div>}
      <div
        className="fp-window"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fx * 100)}
        aria-valuetext={`가로 ${Math.round(fx * 100)}% · 세로 ${Math.round(fy * 100)}%`}
        style={{ width: `${vis.w * 100}%`, height: `${vis.h * 100}%`, left: `${fx * (1 - vis.w) * 100}%`, top: `${fy * (1 - vis.h) * 100}%` }}
        onKeyDown={(e) => {
          const d = e.shiftKey ? 0.2 : 0.05;
          if (e.key === 'ArrowLeft') move(fx - d, fy);
          else if (e.key === 'ArrowRight') move(fx + d, fy);
          else if (e.key === 'ArrowUp') move(fx, fy - d);
          else if (e.key === 'ArrowDown') move(fx, fy + d);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          drag.current = { x0: e.clientX, y0: e.clientY, f0: [fx, fy] };
        }}
        onPointerMove={(e) => {
          const g = drag.current;
          if (!g || !box.current) return;
          const b = box.current.getBoundingClientRect();
          const sx = b.width * (1 - vis.w);
          const sy = b.height * (1 - vis.h);
          move(sx > 1 ? g.f0[0] + (e.clientX - g.x0) / sx : g.f0[0], sy > 1 ? g.f0[1] + (e.clientY - g.y0) / sy : g.f0[1]);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
    </div>
  );
};
