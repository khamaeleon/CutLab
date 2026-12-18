import React, { useEffect, useState } from 'react';
import { api, type TmdbSearchResult } from '../api';

export type WorkPick = TmdbSearchResult & { logo?: { url: string; aspect: number } | null };

/**
 * 영상 최하단 작품 제목: TMDB에서 검색해 고르면 로고(없으면 한국어 제목 글자)를 쓰고,
 * TMDB를 쓸 수 없거나 고르지 않으면 적은 글자를 그대로 쓴다.
 */
export const WorkTitlePicker: React.FC<{
  value: string;
  onChange: (title: string) => void;
  pick: WorkPick | null;
  onPick: (pick: WorkPick | null) => void;
  disabled?: boolean;
}> = ({ value, onChange, pick, onPick, disabled }) => {
  const [configured, setConfigured] = useState(false);
  const [results, setResults] = useState<TmdbSearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api.tmdbStatus().then((s) => setConfigured(s.configured)).catch(() => setConfigured(false)); }, []);

  const search = async () => {
    const q = value.trim();
    if (q.length < 2) { setError('두 글자 이상 적어 주세요'); return; }
    setBusy(true); setError('');
    try {
      const { results: found } = await api.tmdbSearch(q);
      setResults(found.slice(0, 8));
      if (!found.length) setError('검색 결과가 없어요. 적은 글자 그대로 넣어요.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const choose = async (item: TmdbSearchResult) => {
    setResults(null);
    onChange(item.title);
    onPick({ ...item, logo: undefined });
    try {
      const { logo } = await api.tmdbLogo(item.mediaType, item.id);
      onPick({ ...item, logo: logo ?? null });
    } catch {
      onPick({ ...item, logo: null });
    }
  };

  return (
    <div className="work-title-picker">
      <label className="quick-work-title">
        <span className="quick-music-label">작품 제목 <small className="muted">(선택 · {configured ? 'TMDB에서 찾아 고르면 로고를 넣어요' : '드라마·영화 제목을 영상 최하단에 넣어요'})</small></span>
        <span className="work-title-row">
          <input
            aria-label="작품 제목" value={value} maxLength={40} placeholder="예: 교권보호국" disabled={disabled}
            onChange={(e) => { onChange(e.target.value); if (pick) onPick(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && configured) { e.preventDefault(); void search(); } }}
          />
          {configured && <button type="button" disabled={disabled || busy} onClick={() => void search()}>{busy ? '찾는 중…' : 'TMDB 검색'}</button>}
        </span>
      </label>
      {results && results.length > 0 && (
        <ul className="work-title-results" aria-label="TMDB 검색 결과">
          {results.map((r) => (
            <li key={`${r.mediaType}-${r.id}`}>
              <button type="button" onClick={() => void choose(r)}>
                {r.posterUrl ? <img src={r.posterUrl} alt="" /> : <span className="work-title-noposter" aria-hidden="true" />}
                <span><strong>{r.title}</strong><small className="muted">{r.mediaType === 'tv' ? '드라마' : '영화'}{r.year ? ` · ${r.year}` : ''}</small></span>
              </button>
            </li>
          ))}
          <li><button type="button" className="ghost" onClick={() => setResults(null)}>닫고 적은 글자로 넣기</button></li>
        </ul>
      )}
      {pick && (
        <div className="work-title-pick" role="status">
          {pick.logo === undefined ? <span className="muted small">로고 찾는 중…</span>
            : pick.logo ? <><span className="work-title-logo"><img src={pick.logo.url} alt={`${pick.title} 로고`} /></span><span className="muted small">이 로고를 최하단에 넣어요</span></>
            : <span className="muted small">로고가 없어 「{pick.title}」 글자로 넣어요</span>}
          <button type="button" className="ghost" disabled={disabled} onClick={() => onPick(null)}>선택 해제</button>
        </div>
      )}
      {error && <p className="muted small">{error}</p>}
    </div>
  );
};
