import React from 'react';
import { FX_LABELS, SFX_LABELS, totalDuration, type Segment, type Timeline } from '@cutlab/core';

/** 댓글 카드 문구·시각 편집과, AI가 넣은 효과음·강조 효과 목록(빼기). */
export const ExtrasPanel: React.FC<{ t: Timeline; onChange: (patch: Partial<Timeline>) => void; disabled?: boolean }> = ({ t, onChange, disabled }) => {
  const card = t.commentCard;
  const effects = t.segments.flatMap((s, si) => [
    ...(s.sfx ?? []).map((x, i) => ({ si, i, kind: 'sfx' as const, label: `효과음 ${SFX_LABELS[x.name]}`, at: x.at, id: s.id })),
    ...(s.fx ?? []).map((x, i) => ({ si, i, kind: 'fx' as const, label: `효과 ${FX_LABELS[x.type]}`, at: x.at, id: s.id })),
  ]);
  const remove = (si: number, kind: 'sfx' | 'fx', i: number) => {
    const segments = t.segments.map((s, k) => {
      if (k !== si) return s;
      const list = (s[kind] ?? []).filter((_, j) => j !== i);
      const { [kind]: _drop, ...rest } = s;
      return (list.length ? { ...rest, [kind]: list } : rest) as Segment;
    });
    onChange({ segments });
  };
  return (
    <section className="card extras">
      <h3>댓글 카드·효과</h3>
      {card ? (
        <div className="row">
          <label className="field grow">
            <span>댓글 카드 문구</span>
            <input aria-label="댓글 카드 문구" value={card.text} maxLength={60} disabled={disabled} onChange={(e) => onChange({ commentCard: { ...card, text: e.target.value } })} />
          </label>
          <label className="field narrow">
            <span>시작(초)</span>
            <input
              aria-label="댓글 카드 시작"
              type="number"
              min={0}
              step={0.5}
              value={card.at}
              disabled={disabled}
              max={Math.max(0, totalDuration(t) - card.dur)}
              onChange={(e) => onChange({ commentCard: { ...card, at: Math.min(Math.max(0, totalDuration(t) - card.dur), Math.max(0, Number(e.target.value) || 0)) } })}
            />
          </label>
          <button type="button" className="ghost" disabled={disabled} onClick={() => onChange({ commentCard: undefined })}>빼기</button>
        </div>
      ) : (
        <button type="button" className="ghost" disabled={disabled} onClick={() => onChange({ commentCard: { text: '여러분이라면 어떻게 했을까요?', at: 10, dur: 3 } })}>
          + 댓글 카드 넣기
        </button>
      )}
      {effects.length ? (
        <ul className="chips">
          {effects.map((e) => (
            <li key={`${e.kind}-${e.si}-${e.i}`}>
              {e.label} · {e.id} {e.at.toFixed(1)}초
              <button type="button" aria-label={`${e.label} 빼기`} disabled={disabled} onClick={() => remove(e.si, e.kind, e.i)}>×</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">효과음·강조 효과가 없어요</p>
      )}
      <p className="muted small">자막의 [대괄호] 단어는 강조색으로 보여요. 읽을 때는 괄호가 빠져요.</p>
    </section>
  );
};
