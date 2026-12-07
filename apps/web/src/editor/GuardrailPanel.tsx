import React from 'react';
import type { GuardrailIssue, GuardrailRule, Timeline } from '@cutlab/core';

export const GuardrailPanel: React.FC<{
  issues: GuardrailIssue[];
  timeline: Timeline;
  coverage: number;
  onOverride: (rule: GuardrailRule) => void;
}> = ({ issues, timeline, coverage, onOverride }) => {
  const pct = Math.round(coverage * 100);
  return (
    <section className="card guard">
      <h3>수익 창출 점검</h3>
      <div className="coverage" data-testid="coverage" data-state={coverage >= 0.6 ? 'ok' : 'bad'}>
        <span>내레이션 비중 {pct}%</span>
        <div className="bar">
          <i style={{ width: `${Math.min(100, pct)}%` }} />
          <b style={{ left: '60%' }} />
        </div>
      </div>
      {issues.length === 0 ? <p className="ok">문제 없음 ✓</p> : null}
      <ul>
        {issues.map((i) => {
          const overridden = timeline.overrides.includes(i.rule);
          return (
            <li key={i.rule} className={`${i.severity} ${overridden ? 'overridden' : ''}`}>
              <span>{i.severity === 'block' ? '⛔' : '⚠️'} {i.message}</span>
              {i.severity === 'block' && !overridden ? (
                <button type="button" onClick={() => onOverride(i.rule)}>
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
