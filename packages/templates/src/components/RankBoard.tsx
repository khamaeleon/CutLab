import React from 'react';
import { useCurrentFrame } from 'remotion';
import { layoutY, type Timeline } from '@cutlab/core';
import { boardState } from '../fx';
import { FPS } from '../types';

const FONT = '"Black Han Sans", Pretendard, sans-serif';

/**
 * 명대사 순위표: 영상 칸을 덮고, 1위가 맨 위인 자리에 공개된 순위 줄만 그린다(처음엔 비어 있음).
 * 순위 소개(focus)는 그 순위 칸이 생기고 → 대사가 오른쪽에서 밀려 들어와 노랗게 빛난 뒤 → 그 줄 쪽으로 확대되며 사라진다.
 */
export const RankBoard: React.FC<{ t: Timeline }> = ({ t }) => {
  const now = useCurrentFrame() / FPS;
  const board = t.rankBoard;
  if (!board) return null;
  const st = boardState(board.shows, now);
  if (!st) return null;
  const y = layoutY(t.format, t.layout, t.editingPreset);
  const rows = [...board.items].sort((a, b) => a.rank - b.rank);
  const shown = new Set(board.items.slice(0, st.filled).map((x) => x.rank));
  const top = st.settled ? Math.min(...rows.map((r) => r.rank)) : -1;
  const rowH = Math.min(130, (y.videoH - 40) / rows.length);
  // 확대 퇴장: 강조한 줄을 중심으로 커지며 사라진다
  const fi = st.focus !== undefined ? rows.findIndex((r) => r.rank === st.focus) : -1;
  const originY = fi >= 0 ? y.videoH / 2 + (fi - (rows.length - 1) / 2) * rowH : y.videoH / 2;
  return (
    // 확대될 때 영상 칸 밖(제목·자막 자리)으로 넘치지 않게 영상 칸에서 자른다
    <div style={{ position: 'absolute', left: 0, top: y.videoY, width: 1080, height: y.videoH, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: y.videoH, background: 'rgba(8,8,10,0.92)', opacity: st.opacity, transformOrigin: `50% ${originY}px`, transform: `scale(${1 + 1.6 * st.exit})`, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 60px', boxSizing: 'border-box' }}>
        {rows.map((row) => {
          const isFocus = row.rank === st.focus;
          // 자리는 그대로 두고, 공개된 줄과 지금 소개하는 줄만 그린다
          if (!shown.has(row.rank) && !isFocus) return <div key={row.rank} style={{ height: rowH }} />;
          const slot = isFocus ? st.slot : 1;
          const k = isFocus ? st.enter : 1;
          const hot = isFocus || row.rank === top;
          return (
            <div key={row.rank} style={{ height: rowH, display: 'flex', alignItems: 'center', gap: 28, borderBottom: `2px solid rgba(255,255,255,${0.12 * slot})` }}>
              <div style={{ width: 132, flex: 'none', textAlign: 'center', fontFamily: FONT, fontSize: 58, lineHeight: 1.25, borderRadius: 16, background: '#ffd600', color: '#111', border: '4px solid #ffd600', opacity: slot, transform: `scale(${0.6 + 0.4 * slot})` }}>
                {row.rank}위
              </div>
              <div style={{ flex: 1, minWidth: 0, fontFamily: FONT, fontSize: 50, color: hot ? '#ffd600' : '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', opacity: k, transform: `translateX(${(1 - k) * 220}px)` }}>
                {row.text}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
