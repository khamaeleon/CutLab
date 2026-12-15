import React, { useState } from 'react';
import { api, mmss, type Reference, type SearchOrder } from '../api';

/** 1.8억, 5,120만, 22.3만, 4,493 */
export function count(n: number): string {
  if (n >= 100_000_000) return `${Math.round(n / 10_000_000) / 10}억`;
  if (n >= 10_000) {
    const man = n / 10_000;
    return man >= 100 ? `${Math.round(man).toLocaleString('ko-KR')}만` : `${Math.round(man * 10) / 10}만`;
  }
  return n.toLocaleString('ko-KR');
}
const ORDERS: Array<{ id: SearchOrder; label: string }> = [
  { id: 'relevance', label: '관련도순' },
  { id: 'viewCount', label: '조회수순' },
  { id: 'date', label: '최신순' },
];

/** 1단계 오른쪽: 검색어에 맞는 숏츠의 조회수·구독자 수 등을 참고로만 본다. 영상은 받지 않고, 소스로 쓰지 않는다. */
export const ReferenceShorts: React.FC = () => {
  const [q, setQ] = useState('');
  const [order, setOrder] = useState<SearchOrder>('relevance');
  const [results, setResults] = useState<Reference[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const search = async (o = order) => {
    if (!q.trim() || busy) return;
    setBusy(true);
    setMsg('');
    try {
      setResults((await api.ytSearch(q.trim(), o)).results);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <section className="card reference-shorts" aria-label="참고 숏츠">
      <h3>참고 숏츠</h3>
      <p className="muted small">검색한 숏츠의 조회수·구독자 수를 참고만 해요. 영상은 내려받지 않고 소스로도 쓰지 않아요.</p>
      <div className="search">
        <input
          aria-label="참고 숏츠 검색"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void search();
            }
          }}
          placeholder="예: 카지노 차무식, 더 글로리"
        />
        <button type="button" aria-label="숏츠 검색" onClick={() => void search()} disabled={busy || !q.trim()}>{busy ? '찾는 중…' : '검색'}</button>
      </div>
      <div className="ref-order" role="radiogroup" aria-label="정렬">
        {ORDERS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={order === o.id}
            className={order === o.id ? 'on' : ''}
            onClick={() => {
              setOrder(o.id);
              if (results) void search(o.id);
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
      {msg ? <p className="error small" role="alert">{msg}</p> : null}
      {results && results.length === 0 ? <p className="muted small">찾은 숏츠가 없어요.</p> : null}
      <ul className="ref-stats" aria-live="polite">
        {(results ?? []).map((r) => {
          const ratio = r.subscribers ? r.views / r.subscribers : undefined;
          return (
            <li key={r.videoId}>
              {r.thumb ? <img src={r.thumb} alt="" loading="lazy" /> : <div className="thumb" />}
              <div className="info">
                <a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>
                <span className="muted small">
                  {r.channel} · 구독자 {r.subscribers !== undefined ? `${count(r.subscribers)}명` : '비공개'}
                </span>
                <dl>
                  <div><dt>조회수</dt><dd>{count(r.views)}</dd></div>
                  {r.likes !== undefined ? <div><dt>좋아요</dt><dd>{count(r.likes)}</dd></div> : null}
                  {r.comments !== undefined ? <div><dt>댓글</dt><dd>{count(r.comments)}</dd></div> : null}
                  {ratio !== undefined ? <div><dt>구독자 대비</dt><dd>{ratio >= 10 ? Math.round(ratio) : Math.round(ratio * 10) / 10}배</dd></div> : null}
                  {r.durationSec ? <div><dt>길이</dt><dd>{mmss(r.durationSec)}</dd></div> : null}
                  {r.publishedAt ? <div><dt>올린 날</dt><dd>{r.publishedAt.slice(0, 10)}</dd></div> : null}
                </dl>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
