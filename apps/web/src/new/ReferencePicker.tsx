import React, { useState } from 'react';
import { api, mmss, type Reference } from '../api';

const views = (n: number) => (n >= 10000 ? `${Math.round(n / 1000) / 10}만회` : `${n.toLocaleString()}회`);

/** 잘 되는 숏츠를 "참고"로 고른다. 정보만 쓰고 영상은 받지 않는다. */
export const ReferencePicker: React.FC<{ value?: Reference; onChange: (r?: Reference) => void }> = ({ value, onChange }) => {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Reference[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const search = async () => {
    if (!q.trim() || busy) return;
    setBusy(true);
    setMsg('');
    try {
      setResults((await api.ytSearch(q.trim())).results);
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <section className="card reference">
      <h3>참고할 숏츠 (선택)</h3>
      <p className="muted small">잘 되는 숏츠를 하나 고르면 AI가 제목 패턴·구성·말투를 참고해요. 영상은 내려받지 않아요.</p>
      {value ? (
        <div className="ref-picked">
          {value.thumb ? <img src={value.thumb} alt="" /> : null}
          <span>
            참고: {value.title} <span className="muted small">· {value.channel} · {views(value.views)}</span>
          </span>
          <button type="button" className="ghost" onClick={() => onChange(undefined)}>빼기</button>
        </div>
      ) : null}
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
          placeholder="예: 드라마 명장면, 미스터 션샤인 해석"
        />
        <button type="button" aria-label="숏츠 검색" onClick={() => void search()} disabled={busy}>{busy ? '찾는 중…' : '검색'}</button>
      </div>
      {msg ? <p className="error small">{msg}</p> : null}
      {results && results.length === 0 ? <p className="muted small">찾은 숏츠가 없어요.</p> : null}
      <ul className="ref-results">
        {(results ?? []).map((r) => (
          <li key={r.videoId} className={value?.videoId === r.videoId ? 'on' : ''}>
            {r.thumb ? <img src={r.thumb} alt="" loading="lazy" /> : <div className="thumb" />}
            <div className="info">
              <strong>{r.title}</strong>
              <span className="muted small">{[r.channel, views(r.views), r.durationSec ? mmss(r.durationSec) : ''].filter(Boolean).join(' · ')}</span>
            </div>
            <a className="button ghost" href={r.url} target="_blank" rel="noreferrer">보기</a>
            <button type="button" onClick={() => onChange(r)} disabled={value?.videoId === r.videoId}>참고로 고르기</button>
          </li>
        ))}
      </ul>
    </section>
  );
};
