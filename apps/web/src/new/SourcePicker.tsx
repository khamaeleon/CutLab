import React, { useState } from 'react';
import { api, mmss, type LibraryItem, type PdResult } from '../api';

const KIND = { upload: '내 파일', archive: '인터넷 아카이브', commons: '위키미디어' } as const;

const LibraryList: React.FC<{ items: LibraryItem[]; onUse: (it: LibraryItem) => void; onChanged: () => void }> = ({ items, onUse, onChanged }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setError('');
    try {
      await api.uploadToLibrary(f);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <label className="drop small">
        <input type="file" accept="video/*,.mov,.mp4,.mkv,.webm" aria-label="클립 파일" hidden onChange={(e) => upload(e.target.files?.[0])} />
        {busy ? '올리는 중…' : '＋ 내 파일 올리기 (OBS 녹화본 등)'}
      </label>
      {error ? <p className="error">{error}</p> : null}
      {items.length === 0 ? <p className="muted small">아직 라이브러리가 비어 있어요.</p> : null}
      <ul className="lib">
        {items.map((it) => {
          const usable = !!it.file && (it.status === 'ready' || it.status === 'processing');
          return (
            <li key={it.id}>
              <div>
                <strong>{it.title}</strong>
                <span className="muted small">
                  {' '}· {KIND[it.kind]}
                  {it.duration ? ` · ${mmss(it.duration)}` : ''}
                  {it.attribution ? ` · ${it.attribution.license}` : ''}
                </span>
                {it.status === 'downloading' ? <span className="muted small"> · 받는 중 {it.progress ?? 0}%</span> : null}
                {it.status === 'processing' ? <span className="muted small"> · 미리보기 준비 중</span> : null}
                {it.status === 'error' ? <span className="error small"> · {it.error}</span> : null}
              </div>
              <div className="row-actions">
                {it.status === 'error' && it.origin ? (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.reimport(it.id);
                      } finally {
                        onChanged();
                      }
                    }}
                  >
                    다시 받기
                  </button>
                ) : (
                  <button type="button" onClick={() => onUse(it)} disabled={!usable}>
                    + 사용
                  </button>
                )}
                <button
                  type="button"
                  className="ghost"
                  aria-label={`${it.title} 삭제`}
                  onClick={async () => {
                    await api.deleteFromLibrary(it.id);
                    onChanged();
                  }}
                >
                  ✕
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const PdSearch: React.FC<{ onImported: () => void }> = ({ onImported }) => {
  const [source, setSource] = useState<'archive' | 'commons'>('archive');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PdResult[] | null>(null);
  const [english, setEnglish] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const search = async () => {
    if (!q.trim() || busy) return;
    setBusy(true);
    setMsg('');
    try {
      const r = await api.pdSearch(source, q.trim());
      setResults(r.results);
      setEnglish(r.englishQuery !== q.trim() ? r.englishQuery : '');
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pd">
      <div className="seg-toggle">
        <button type="button" className={source === 'archive' ? 'on' : ''} onClick={() => setSource('archive')}>🏛️ 인터넷 아카이브</button>
        <button type="button" className={source === 'commons' ? 'on' : ''} onClick={() => setSource('commons')}>🌐 위키미디어 공용</button>
      </div>
      {/* 바깥 「새로 만들기」 양식 안에 있으므로 form을 쓰지 않는다(중첩 form은 Enter 시 바깥 양식이 제출됨). */}
      <div className="search">
        <input
          aria-label="영화 검색"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void search();
            }
          }}
          placeholder="영화 제목·인물·장르 (한글도 돼요 · 예: 찰리 채플린, 셜록 홈즈)"
        />
        <button type="button" onClick={() => void search()} disabled={busy}>{busy ? '찾는 중…' : '검색'}</button>
      </div>
      <p className="muted small">
        퍼블릭 도메인·CC0·CC BY·CC BY-SA 영화만 보여요. 가져오면 출처가 설명란에 자동으로 붙어요. 위키미디어는 올린 사람이 적은 라이선스라, 완성본은 먼저 비공개로 올려 저작권 표시가 뜨는지 확인해 주세요.
      </p>
      {english ? <p className="muted small">🔤 영어로 바꿔 찾았어요: {english}</p> : null}
      {msg ? <p className="error">{msg}</p> : null}
      {results && results.length === 0 ? <p className="muted">찾은 영화가 없어요. 다른 말로 찾아 주세요.</p> : null}
      <ul className="pd-results">
        {(results ?? []).map((r) => (
          <li key={`${r.source}-${r.id}`}>
            {r.thumb ? <img src={r.thumb} alt="" loading="lazy" /> : <div className="thumb" />}
            <div className="info">
              <strong>{r.title}</strong>
              <span className="muted small">
                {[r.year, r.creator, r.license, r.duration ? mmss(r.duration) : ''].filter(Boolean).join(' · ')}
              </span>
            </div>
            <a className="button ghost" href={r.sourceUrl} target="_blank" rel="noreferrer">보기</a>
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.pdImport(r.source, r.id);
                  setMsg('');
                  onImported();
                } catch (err) {
                  setMsg((err as Error).message);
                }
              }}
            >
              가져오기
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const SourcePicker: React.FC<{ items: LibraryItem[]; onUse: (it: LibraryItem) => void; onChanged: () => void }> = ({ items, onUse, onChanged }) => {
  const [tab, setTab] = useState<'library' | 'pd'>('library');
  return (
    <section className="card">
      <h3>1. 소스 고르기</h3>
      <div role="tablist" className="tabs">
        <button role="tab" type="button" aria-selected={tab === 'library'} className={tab === 'library' ? 'on' : ''} onClick={() => setTab('library')}>
          내 라이브러리
        </button>
        <button role="tab" type="button" aria-selected={tab === 'pd'} className={tab === 'pd' ? 'on' : ''} onClick={() => setTab('pd')}>
          퍼블릭 도메인 찾기
        </button>
      </div>
      {tab === 'library' ? (
        <LibraryList items={items} onUse={onUse} onChanged={onChanged} />
      ) : (
        <PdSearch
          onImported={() => {
            onChanged();
            setTab('library');
          }}
        />
      )}
    </section>
  );
};
