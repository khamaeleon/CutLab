import React from 'react';
import { HARD_BLOCKS, type GuardrailIssue, type GuardrailRule, type Timeline } from '@cutlab/core';

export const GuardrailPanel: React.FC<{
  issues: GuardrailIssue[];
  timeline: Timeline;
  coverage: number;
  onOverride: (rule: GuardrailRule) => void;
  /** 저장하지 않은 편집이 있거나 작업 중이면 무시 버튼을 잠근다. */
  disabled?: boolean;
}> = ({ issues, timeline, coverage, onOverride, disabled }) => {
  const pct = Math.round(coverage * 100);
  return (
    <section className="card guard">
      <h3>수익 창출 점검</h3>
      {timeline.narrationMode === 'caption' ? <p className="muted small">나레이션은 자막만 사용해요.</p> : <div className="coverage" data-testid="coverage" data-state={coverage >= 0.6 ? 'ok' : 'bad'}>
        <span>내레이션 비중 {pct}%</span>
        <div className="bar">
          <i style={{ width: `${Math.min(100, pct)}%` }} />
          <b style={{ left: '60%' }} />
        </div>
      </div>}
      {issues.length === 0 ? <p className="ok">문제 없음 ✓</p> : null}
      <ul>
        {issues.map((i) => {
          const overridden = timeline.overrides.includes(i.rule);
          return (
            <li key={i.rule} className={`${i.severity} ${overridden ? 'overridden' : ''}`}>
              <span>{i.severity === 'block' ? '⛔' : '⚠️'} {i.message}</span>
              {i.severity === 'block' && !overridden && !HARD_BLOCKS.includes(i.rule) ? (
                <button type="button" onClick={() => onOverride(i.rule)} disabled={disabled} title={disabled ? '변경 저장 후에 할 수 있어요' : undefined}>
                  무시하고 진행
                </button>
              ) : null}
              {overridden ? <em>무시함</em> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
