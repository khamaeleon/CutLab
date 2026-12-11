import React from 'react';
import { Easing, useCurrentFrame } from 'remotion';
import { cardProgress } from '../fx';
import { FPS } from '../types';
import { resolveSrc } from './VideoBox';

/** 채널 주인이 시청자에게 던지는 질문 카드. 가짜 아이디·좋아요 수는 넣지 않는다. */
export const CommentCard: React.FC<{ card?: { text: string; at: number; dur: number }; channel?: { name: string; icon?: string }; y: number }> = ({
  card, channel, y,
}) => {
  const t = useCurrentFrame() / FPS;
  if (!card) return null;
  const p = Easing.out(Easing.cubic)(cardProgress(card, t));
  if (p <= 0) return null;
  const name = channel?.name ?? '내 채널';
  return (
    <div
      style={{
        position: 'absolute', left: 60, right: 60, top: y, opacity: p, transform: `translateY(${(1 - p) * 40}px) scale(${0.96 + 0.04 * p})`,
        background: '#fff', borderRadius: 28, padding: '26px 32px', display: 'flex', gap: 22, alignItems: 'flex-start',
        boxShadow: '0 18px 40px rgba(0,0,0,0.45)', fontFamily: 'Pretendard, "Noto Sans JP", "Noto Sans SC", sans-serif',
      }}
    >
      {channel?.icon ? (
        <img src={resolveSrc(channel.icon)} style={{ width: 76, height: 76, borderRadius: 38, objectFit: 'cover', flex: 'none' }} />
      ) : (
        <div style={{ width: 76, height: 76, borderRadius: 38, background: '#e0336b', color: '#fff', fontSize: 40, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          {[...name][0]}
        </div>
      )}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 30, fontWeight: 700, color: '#606060' }}>@{name}</div>
        <div style={{ fontSize: 44, fontWeight: 800, color: '#111', lineHeight: 1.3, wordBreak: 'keep-all' }}>{card.text}</div>
      </div>
    </div>
  );
};
