import React from 'react';
import { Img, useCurrentFrame } from 'remotion';
import { layoutY, type Timeline } from '@cutlab/core';
import { posterState } from '../fx';
import { resolveSrc } from './VideoBox';
import { FPS } from '../types';

const FONT = '"Black Han Sans", Pretendard, sans-serif';

/** 작품 소개: 영상 칸에 흐린 포스터 배경, 왼쪽에 포스터 카드(천천히 확대), 오른쪽에 「오늘의 명대사(명장면)」·작품 제목·연도. */
export const PosterIntro: React.FC<{ t: Timeline; src?: string }> = ({ t, src }) => {
  const now = useCurrentFrame() / FPS;
  const p = t.workPoster;
  if (!p || !src || p.at === undefined || !p.dur) return null;
  const st = posterState({ at: p.at, dur: p.dur }, now);
  if (!st) return null;
  const y = layoutY(t.format, t.layout, t.editingPreset);
  const H = y.videoH;
  const cardH = Math.round(H * 0.84);
  const cardW = Math.round(cardH * p.aspect);
  const img = resolveSrc(src);
  return (
    <div style={{ position: 'absolute', left: 0, top: y.videoY, width: 1080, height: H, overflow: 'hidden', opacity: st.opacity }}>
      <Img src={img} style={{ position: 'absolute', inset: -40, width: 1160, height: H + 80, objectFit: 'cover', filter: 'blur(28px) brightness(0.35)' }} />
      <div style={{ position: 'absolute', left: 60, top: (H - cardH) / 2, width: cardW, height: cardH, borderRadius: 18, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.7)', transform: `translateY(${(1 - st.enter) * 60}px) scale(${st.zoom})`, opacity: st.enter }}>
        <Img src={img} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
      <div style={{ position: 'absolute', left: 60 + cardW + 44, right: 50, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 22, opacity: st.text, transform: `translateX(${(1 - st.text) * 50}px)` }}>
        <span style={{ alignSelf: 'flex-start', padding: '8px 22px', borderRadius: 999, background: '#ffd600', color: '#111', fontFamily: FONT, fontSize: 40 }}>오늘의 {t.category === 'scenes' ? '명장면' : t.category === 'fun' ? '웃긴 장면' : '명대사'}</span>
        <div style={{ fontFamily: FONT, fontSize: 84, lineHeight: 1.15, color: '#fff', wordBreak: 'keep-all' }}>{t.workTitle}</div>
        {p.year ? <div style={{ fontFamily: 'Pretendard, sans-serif', fontWeight: 700, fontSize: 38, color: '#c9c9c9' }}>{p.year}</div> : null}
      </div>
    </div>
  );
};
