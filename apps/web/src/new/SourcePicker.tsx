import React, { useState } from 'react';
import { usable } from './autoUse';
import { useMe } from '../me';
import { api, libraryFileUrl, mmss, type Clip, type LibraryItem, type LocalFile, type PdResult } from '../api';

const KIND = { upload: '내 파일', archive: '인터넷 아카이브', commons: '위키미디어' } as const;


/** 파일을 고르면 라이브러리에 올리고 바로 클립으로 쓴다. 아래에는 받는 중·실패한 항목만 보인다. */
/** 고른 영상 한 개: 미리보기로 맞게 골랐는지 확인하고, 아니면 빼고 다시 고른다. */
const PickedPreview: React.FC<{ index: number; clip: Clip; item?: LibraryItem; onRemove: () => void }> = ({ index, clip, item, onRemove }) => (
  <figure className="picked-preview">
    {item?.status === 'ready' ? (
      <video src={`${libraryFileUrl(item.id, 'preview.mp4')}#t=${clip.start}`} controls muted playsInline preload="metadata" aria-label={`${item.title} 미리보기`} />
    ) : (
      <div className="picked-wait" aria-live="polite">
        {item?.status === 'downloading' ? `받는 중 ${item.progress ?? 0}%` : '미리보기 준비 중…'}
      </div>
    )}
    <figcaption>
      <span>
        <strong>{item?.title ?? '(삭제된 항목)'}</strong>
        {item?.duration ? <span className="muted small"> · {mmss(item.duration)}</span> : null}
      </span>
      <button type="button" className="danger-ghost" aria-label={`${index + 1}번 영상 삭제`} onClick={onRemove}>
        삭제
      </button>
    </figcaption>
  </figure>
);

const UploadBox: React.FC<{
  items: LibraryItem[];
  clips: Clip[];
  onRemove: (i: number) => void;
  onPicked: (it: LibraryItem) => void;
  onChanged: () => void;
}> = ({ items, clips, onRemove, onPicked, onChanged }) => {
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const upload = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    if (!f) return;
    setBusy(true);
    setPct(0);
    setProcessing(false);
    setError('');
    try {
      onPicked(await api.uploadToLibrary(f, (r) => setPct(Math.round(r * 100)), (st) => setProcessing(st === 'processing')));
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      input.value = '';
    }
  };
  const inFlight = items.filter((it) => (it.status === 'downloading' && !clips.some((c) => c.libraryId === it.id)) || it.status === 'error');
  const uniqueSources = clips.reduce<Array<{ clip: Clip; firstClipIndex: number }>>((sources, clip, index) => {
    if (!sources.some((source) => source.clip.libraryId === clip.libraryId)) sources.push({ clip, firstClipIndex: index });
    return sources;
  }, []);
  return (
    <div className={`source-upload-layout ${clips.length ? 'has-clips' : ''}`}>
      {uniqueSources.map(({ clip, firstClipIndex }) => <PickedPreview key={clip.libraryId} index={firstClipIndex} clip={clip} item={items.find((x) => x.id === clip.libraryId)} onRemove={() => onRemove(firstClipIndex)} />)}
      <label className={`drop source-drop ${clips.length ? 'small add' : ''}`}>
        <input type="file" accept="video/*,.mov,.mp4,.mkv,.webm" aria-label="클립 파일" hidden disabled={busy} onChange={(e) => upload(e.currentTarget)} />
        <span className="source-upload-icon" aria-hidden="true">↑</span>
        <strong>{busy ? (processing ? '처리 중…' : `올리는 중 · ${pct}%`) : clips.length ? '영상 하나 더 추가하기' : '영상을 여기에 끌어 놓거나'}</strong>
        <span className="source-upload-action">{busy ? '업로드 중' : '영상 파일 선택'}</span>
        <small>MP4, MOV, MKV, WEBM 지원</small>
      </label>
      {error || inFlight.length ? (
        <div className="source-upload-status">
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
export const FolderList: React.FC<{ items: LibraryItem[]; onImported: (it: LibraryItem) => void }> = ({ items, onImported }) => {
  const me = useMe();
  const owner = !!me?.owner;
  const [data, setData] = useState<{ files: LocalFile[]; missing: string[] } | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => api.localFiles().then(setData).catch((e) => setMsg(e.message));
  React.useEffect(() => {
    if (owner) void load();
  }, [owner]);
  // 주인 전용: 친구 화면, 그리고 불러오기 전에는 그리지 않는다.
  if (!owner) return null;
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

/** onUse는 받는 중인 항목도 받을 수 있다(다 받으면 쓰는 건 부모가 맡는다). */
export const SourcePicker: React.FC<{ items: LibraryItem[]; clips: Clip[]; onRemove: (i: number) => void; onUse: (it: LibraryItem) => void; onChanged: () => void }> = ({ items, clips, onRemove, onUse, onChanged }) => {
  const picked = onUse;
  return (
    <section className="card source-picker-card">
      <div className="source-picker-heading">
        <div><h3>영상 소스 선택</h3><p>숏츠에 사용할 영상을 선택해 주세요.</p></div>
        <span className="source-step-chip">STEP 1</span>
      </div>
      <UploadBox items={items} clips={clips} onRemove={onRemove} onPicked={picked} onChanged={onChanged} />
    </section>
  );
};
