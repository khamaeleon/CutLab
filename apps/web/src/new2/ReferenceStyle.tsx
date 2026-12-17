import React, { useEffect, useRef, useState } from 'react';
import { defaultRecipe, youtubeId, type StyleRecipe } from '@cutlab/core';
import { api, mmss, type Reference } from '../api';
import { count } from '../new/ReferenceShorts';

const POLL_MS = 1000;

/**
 * 단계별 만들기 2 오른쪽: 참고 숏츠를 검색하거나 링크를 붙여 넣어 스타일 레시피를 받는다.
 * 영상은 받지 않는다(서버가 Gemini에 링크만 넘김). 참고 영상은 공식 임베드로만 보여 준다.
 */
export const ReferenceStyle: React.FC<{ onRecipe: (r: StyleRecipe) => void }> = ({ onRecipe }) => {
  const [link, setLink] = useState('');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Reference[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  const linkId = youtubeId(link);
  const poll = (id: string) => {
    timer.current = setTimeout(async () => {
      try {
        const s = await api.referenceStyleStatus(id);
        if (s.status === 'ready') { setAnalyzing(false); onRecipe(s.recipe); }
        else if (s.status === 'error') { setAnalyzing(false); setError(s.error); }
        else poll(id);
      } catch (e) { setAnalyzing(false); setError((e as Error).message); }
    }, POLL_MS);
  };
  const analyze = async (url: string, info?: { title?: string; channel?: string }) => {
    const id = youtubeId(url);
    if (!id || analyzing) return;
    clearTimeout(timer.current);
    setVideoId(id); setError(''); setAnalyzing(true);
    try {
      const res = await api.referenceStyle(url, info);
      if (res.status === 'ready') { setAnalyzing(false); onRecipe(res.recipe); }
      else poll(id);
    } catch (e) { setAnalyzing(false); setError((e as Error).message); }
  };
  const search = async () => {
    if (!q.trim() || searching) return;
    setSearching(true); setError('');
    try { setResults((await api.ytSearch(q.trim(), 'viewCount')).results); }
    catch (e) { setError((e as Error).message); }
    setSearching(false);
  };

  return (
    <section className="card n2-ref" aria-label="참고 숏츠">
      <h3>참고 숏츠</h3>
      <p className="muted small">따라 할 숏츠를 고르면 흐름·컷 길이·화면 색을 뽑아요. 영상은 내려받지 않아요.</p>
      <div className="search">
        <input aria-label="참고 숏츠 링크" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.youtube.com/shorts/…"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void analyze(link); } }} />
        <button type="button" disabled={!linkId || analyzing} onClick={() => void analyze(link)}>분석</button>
      </div>
      {link.trim() && !linkId && <p className="muted small" role="status">유튜브 영상 주소를 넣어 주세요</p>}
      <div className="search">
        <input aria-label="참고 숏츠 검색" value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 검사 자백, 더 글로리"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void search(); } }} />
        <button type="button" disabled={searching || !q.trim()} onClick={() => void search()}>{searching ? '찾는 중…' : '검색'}</button>
      </div>
      {results && <ul className="n2-results">
        {results.length === 0 && <li className="muted small">검색 결과가 없어요</li>}
        {results.map((r) => (
          <li key={r.videoId}>
            <span className="n2-result-title">{r.title}</span>
            <small className="muted">{r.channel} · 조회수 {count(r.views)} · {mmss(r.durationSec)}</small>
            <button type="button" disabled={analyzing} onClick={() => { setLink(r.url); void analyze(r.url, { title: r.title, channel: r.channel }); }}>이걸로</button>
          </li>
        ))}
      </ul>}
      {videoId && <iframe className="n2-embed" title="참고 숏츠" src={`https://www.youtube-nocookie.com/embed/${videoId}`} allow="encrypted-media; picture-in-picture" allowFullScreen />}
      {analyzing && <p role="status" className="n2-wait">참고 숏츠를 보는 중… (1~2분)</p>}
      {error && <div className="n2-error">
        <p className="error" role="alert">{error}</p>
        <button type="button" onClick={() => { setError(''); onRecipe(defaultRecipe()); }}>기본 레시피로 시작</button>
      </div>}
    </section>
  );
};
