import React, { useState } from 'react';
import { api, mmss, type LibraryItem, type LocalFile, type PdResult } from '../api';

const KIND = { upload: '내 파일', archive: '인터넷 아카이브', commons: '위키미디어' } as const;

const usable = (it?: LibraryItem) => !!it?.file && (it.status === 'ready' || it.status === 'processing');

/** 파일을 고르면 라이브러리에 올리고 바로 클립으로 쓴다. 아래에는 받는 중·실패한 항목만 보인다. */
const UploadBox: React.FC<{ items: LibraryItem[]; onPicked: (it: LibraryItem) => void; onChanged: () => void }> = ({ items, onPicked, onChanged }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    if (!f) return;
    setBusy(true);
    setError('');
    try {
      onPicked(await api.uploadToLibrary(f));
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      input.value = '';
    }
  };
  const inFlight = items.filter((it) => it.status === 'downloading' || it.status === 'error');
  return (
    <div>
      <label className="drop small">
        <input type="file" accept="video/*,.mov,.mp4,.mkv,.webm" aria-label="클립 파일" hidden disabled={busy} onChange={(e) => upload(e.currentTarget)} />
        {busy ? '올리는 중…' : '＋ 영상 파일 고르기 (고르면 바로 써요 · OBS 녹화본 등)'}
      </label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {inFlight.length ? (
        <ul className="lib" aria-label="가져오는 중인 영상">
          {inFlight.map((it) => (
            <li key={it.id}>
              <div>
                <strong>{it.title}</strong>
                <span className="muted small"> · {KIND[it.kind]}</span>
                {it.status === 'downloading' ? <span className="muted small" aria-live="polite"> · 받는 중 {it.progress ?? 0}% · 다 받으면 바로 써요</span> : null}
                {it.status === 'error' ? <span className="error small"> · {it.error}</span> : null}
              </div>
              <div className="row-actions">
                {it.status === 'error' && it.origin ? (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        onPicked(await api.reimport(it.id));
                      } finally {
                        onChanged();
                      }
                    }}
                  >
                    다시 받기
                  </button>
                ) : null}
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
          ))}
        </ul>
      ) : null}
    </div>
  );
};

const PdSearch: React.FC<{ onImported: (it: LibraryItem) => void }> = ({ onImported }) => {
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
                  const it = await api.pdImport(r.source, r.id);
                  setMsg('');
                  onImported(it);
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

const mb = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)}GB` : `${Math.round(n / 1e6)}MB`);

/** 설정한 영상 폴더(기본 ~/Movies)의 파일을 골라 라이브러리로 가져온다. */
const FolderList: React.FC<{ items: LibraryItem[]; onImported: (it: LibraryItem) => void }> = ({ items, onImported }) => {
  const [data, setData] = useState<{ files: LocalFile[]; missing: string[] } | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => api.localFiles().then(setData).catch((e) => setMsg(e.message));
  React.useEffect(() => {
    void load();
  }, []);
  return (
    <div>
      <p className="muted small">
        설정한 영상 폴더의 파일이에요. 고르면 바로 써요. 원본은 그대로 두고 복사해서 써요. 폴더는 <a href="#/settings">설정</a>에서 바꿔요.{' '}
        <button type="button" className="link" onClick={() => void load()}>새로고침</button>
      </p>
      {data?.missing.length ? <p className="error small">찾을 수 없는 폴더: {data.missing.join(', ')}</p> : null}
      {msg ? <p className="error small">{msg}</p> : null}
      {data && data.files.length === 0 ? <p className="muted small">폴더에 영상 파일(mp4·mov·mkv·webm·m4v)이 없어요.</p> : null}
      <ul className="lib">
        {(data?.files ?? []).map((f) => {
          const existing = items.find((i) => i.localPath === f.path && usable(i));
          return (
          <li key={f.path}>
            <div>
              <strong>{f.name}</strong>
              <span className="muted small">
                {' '}· {mb(f.size)}
                {f.mtime ? ` · ${new Date(f.mtime).toLocaleDateString('ko-KR')}` : ''}
                {existing ? ' · 가져옴' : ''}
              </span>
            </div>
            <div className="row-actions">
              <button
                type="button"
                aria-label={`${f.name} 사용`}
                disabled={!!busy}
                onClick={async () => {
                  if (existing) return onImported(existing);
                  setBusy(f.path);
                  setMsg('');
                  try {
                    onImported(await api.importLocal(f.path));
                  } catch (e) {
                    setMsg((e as Error).message);
                  }
                  setBusy('');
                }}
              >
                {busy === f.path ? '가져오는 중…' : '사용'}
              </button>
            </div>
          </li>
          );
        })}
      </ul>
    </div>
  );
};

export const SourcePicker: React.FC<{ items: LibraryItem[]; onUse: (it: LibraryItem) => void; onChanged: () => void }> = ({ items, onUse, onChanged }) => {
  const [tab, setTab] = useState<'upload' | 'folder' | 'pd'>('upload');
  // 아직 받는 중인 항목은 다 받는 대로 바로 쓴다
  const [waiting, setWaiting] = useState<string[]>([]);
  React.useEffect(() => {
    if (!waiting.length) return;
    const done = waiting.filter((id) => usable(items.find((i) => i.id === id)));
    const gone = waiting.filter((id) => { const it = items.find((i) => i.id === id); return it?.status === 'error'; });
    if (!done.length && !gone.length) return;
    for (const id of done) onUse(items.find((i) => i.id === id)!);
    setWaiting((w) => w.filter((id) => !done.includes(id) && !gone.includes(id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);
  const picked = (it: LibraryItem) => {
    if (usable(it)) onUse(it);
    else setWaiting((w) => (w.includes(it.id) ? w : [...w, it.id]));
  };
  const tabBtn = (id: typeof tab, label: string) => (
    <button role="tab" type="button" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
      {label}
    </button>
  );
  return (
    <section className="card">
      <h3>소스 고르기</h3>
      <div role="tablist" className="tabs">
        {tabBtn('upload', '파일 올리기')}
        {tabBtn('folder', '내 폴더')}
        {tabBtn('pd', '퍼블릭 도메인 찾기')}
      </div>
      {tab === 'upload' ? (
        <UploadBox items={items} onPicked={picked} onChanged={onChanged} />
      ) : tab === 'folder' ? (
        <FolderList items={items} onImported={(it) => { picked(it); onChanged(); }} />
      ) : (
        <PdSearch
          onImported={(it) => {
            picked(it);
            onChanged();
            setTab('upload');
          }}
        />
      )}
    </section>
  );
};
