import React from 'react';
import type { QaReport } from '../api';

const KIND: Record<string, string> = { black: '화면', silence: '소리', loudness: '음량', cut: '대사 잘림', visual: 'AI 화면', facts: 'AI 사실', 'ai-error': '검사' };

/** 렌더링 뒤 자동 검수 결과. 경고일 뿐 업로드를 막지 않는다. */
export const QaPanel: React.FC<{ qa?: QaReport | null; onRerun: () => void; disabled?: boolean; onSeek: (sec: number) => void }> = ({ qa, onRerun, disabled, onSeek }) => (
  <section className="card qa">
    <h3>자동 검수</h3>
    {!qa ? (
      <p className="muted small">렌더링이 끝나면 자동으로 검사해요.</p>
    ) : qa.issues.length === 0 ? (
      <p className="ok small">문제를 찾지 못했어요.</p>
    ) : (
      <ul className="qa-list">
        {qa.issues.map((i, k) => (
          <li key={k} className={i.severity}>
            <strong>{KIND[i.kind] ?? i.kind}</strong>{' '}
            {i.at !== undefined ? (
              <button type="button" className="link" onClick={() => onSeek(i.at!)}>{i.at.toFixed(1)}초</button>
            ) : i.segment ? (
              <span className="muted">{i.segment}</span>
            ) : null}{' '}
            {i.message}
          </li>
        ))}
      </ul>
    )}
    <button type="button" className="ghost" disabled={disabled} onClick={onRerun}>다시 검수</button>
  </section>
);
