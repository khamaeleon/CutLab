import React, { useState } from 'react';
import { api, type WorkCheckResult } from '../api';

const DEMAND = { high: '수요 높음', mid: '수요 보통', low: '수요 낮음', unknown: '자료 없음' } as const;
const LONGEVITY = { good: '오래 남아 있음', some: '일부만 남아 있음', none: '오래된 숏츠 없음', unknown: '자료 없음' } as const;
const views = (n: number) => (n >= 10000 ? `${Math.round(n / 1000) / 10}만` : n.toLocaleString('ko-KR'));

/** 작품 선정 점검: 같은 작품 숏츠의 조회수 고점(수요)과 1년 넘게 남아 있는지(배급사 위험 참고)를 보여 준다. */
export const WorkCheck: React.FC<{ title: string }> = ({ title }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<WorkCheckResult | null>(null);
  const query = title.trim();
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      setResult(await api.workCheck(query));
    } catch (e) {
      setResult(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const stale = result && result.query !== query;
  return (
    <section className="work-check" aria-label="작품 선정 점검">
      <div className="work-check-head">
        <strong>작품 선정 점검</strong>
        <button type="button" onClick={() => void run()} disabled={busy || !query}>
          {busy ? '확인 중…' : result && !stale ? '다시 확인' : '점검하기'}
        </button>
      </div>
      <p className="muted small">같은 작품 숏츠의 최고 조회수(수요)와, 1년 넘게 남아 있는 숏츠가 있는지 확인해요. 남아 있다고 권리자가 허락한 건 아니니 참고만 해 주세요.</p>
      {error ? <p className="error small" role="status">{error}</p> : null}
      {result && !stale ? (
        <div className="work-check-result" role="status">
          <div className="work-check-badges">
            <span data-level={result.demand}>{DEMAND[result.demand]}</span>
            <span data-level={result.longevity}>{LONGEVITY[result.longevity]}</span>
          </div>
          <ul>
            {result.notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
          {result.top.length ? (
            <ol className="work-check-top" aria-label="조회수 상위 숏츠">
              {result.top.map((s) => (
                <li key={s.videoId}>
                  <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
                  <span className="muted small"> · {s.channel} · {views(s.views)}회 · {s.publishedAt.slice(0, 10)}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}
    </section>
  );
};
