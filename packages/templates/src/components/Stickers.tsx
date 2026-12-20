import React from 'react';
import { useCurrentFrame } from 'remotion';
import type { Sticker } from '@cutlab/core';
import { noteState, stickerState } from '../fx';
import { FPS } from '../types';

const FONT = '"Black Han Sans", Pretendard, sans-serif';
/** 만화 폭발 모양(16꼭지 별) */
const BURST = Array.from({ length: 32 }, (_, i) => {
  const r = i % 2 ? 36 : 50;
  const a = (Math.PI * 2 * i) / 32;
  return `${50 + r * Math.cos(a)}% ${50 + r * Math.sin(a)}%`;
}).join(',');

const Body: React.FC<{ s: Sticker }> = ({ s }) => {
  if (s.kind === 'burst') {
    return (
      <div style={{ position: 'relative', width: 360, height: 260, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ position: 'absolute', inset: -10, background: '#111', clipPath: `polygon(${BURST})` }} />
        <div style={{ position: 'absolute', inset: 0, background: '#ffd600', clipPath: `polygon(${BURST})` }} />
        <span style={{ position: 'relative', fontFamily: FONT, fontSize: 92, color: '#e8202a', WebkitTextStroke: '6px #111', paintOrder: 'stroke fill', whiteSpace: 'nowrap' }}>{s.text}</span>
      </div>
    );
  }
  if (s.kind === 'rank') {
    return (
      <div style={{ minWidth: 150, padding: '6px 26px', borderRadius: 22, background: '#ffd600', border: '6px solid #111', fontFamily: FONT, fontSize: 88, lineHeight: 1.1, color: '#111', textAlign: 'center', whiteSpace: 'nowrap', boxShadow: '0 12px 26px rgba(0,0,0,0.55)' }}>
        {s.text}
      </div>
    );
  }
  if (s.kind === 'stamp') {
    return (
      <div style={{ padding: '10px 30px', border: '9px solid #e8202a', borderRadius: 18, fontFamily: FONT, fontSize: 84, color: '#e8202a', background: 'rgba(0,0,0,0.35)', whiteSpace: 'nowrap', boxShadow: '0 0 0 4px rgba(0,0,0,0.5)' }}>
        {s.text}
      </div>
    );
  }
  return (
    <div style={{ padding: '12px 34px', borderRadius: 999, background: '#e8202a', fontFamily: FONT, fontSize: 64, color: '#fff', whiteSpace: 'nowrap', boxShadow: '0 10px 24px rgba(0,0,0,0.5)', border: '5px solid #fff' }}>
      {s.text}
    </div>
  );
};

/** 하이라이트를 강조하는 스티커(폭발·라벨·도장). 출력 시간 기준으로 튀어나왔다 사라진다. */
export const Stickers: React.FC<{ stickers?: Sticker[] }> = ({ stickers }) => {
  const t = useCurrentFrame() / FPS;
  return (
    <>
      {(stickers ?? []).map((s, i) => {
        if (s.kind === 'note') {
          const n = noteState(s, t);
          if (!n) return null;
          return (
            <div key={i} style={{ position: 'absolute', left: 60, right: 60, top: s.y, opacity: n.opacity, transform: `translateY(calc(-50% + ${n.y}px))`, textAlign: 'center' }}>
              <div style={{ width: 90, height: 6, background: '#ffd600', margin: '0 auto 22px', borderRadius: 3 }} />
              <div style={{ fontFamily: FONT, fontSize: 64, lineHeight: 1.3, color: '#ffd600', wordBreak: 'keep-all', WebkitTextStroke: '8px #000', paintOrder: 'stroke fill' }}>
                {/* 쉼표에서 줄을 나눠 한 단어만 다음 줄로 넘어가지 않게 */}
                {s.text.split(/(?<=,)\s*/).map((line, j) => <div key={j}>{line}</div>)}
              </div>
            </div>
          );
        }
        const st = stickerState(s, t);
        if (!st) return null;
        return (
          <div key={i} style={{ position: 'absolute', left: s.x, top: s.y, opacity: st.opacity, transform: `translate(-50%, -50%) rotate(${s.rotate ?? 0}deg) scale(${st.scale})` }}>
            <Body s={s} />
          </div>
        );
      })}
    </>
  );
};
