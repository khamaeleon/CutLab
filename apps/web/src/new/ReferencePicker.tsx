import React, { useState } from 'react';
import { api, mmss, type IdentifiedWork, type LibraryItem, type PdResult, type Reference } from '../api';

const views = (n: number) => (n >= 10000 ? `${Math.round(n / 1000) / 10}만회` : `${n.toLocaleString()}회`);

/** 잘 되는 숏츠를 "참고"로 고른다. 정보만 쓰고 영상은 받지 않는다. */
/** 고른 참고 숏츠가 다루는 작품·장면을 알아보고, 퍼블릭 도메인 원본이 있으면 그 원본을 가져온다. */
const OriginalFinder: React.FC<{ reference: Reference; onPick: (it: LibraryItem) => void; onScene: (scene?: string) => void }> = ({ reference, onPick, onScene }) => {
  const [state, setState] = useState<{ work: IdentifiedWork; results: PdResult[] } | null>(null);
  const [busy, setBusy] = useState(true);
  const [msg, setMsg] = useState('');
  const [taken, setTaken] = useState<string[]>([]);
  React.useEffect(() => {
    let live = true;
    setBusy(true);
    setState(null);
    setMsg('');
    api
      .identifyReference(reference)
      .then((r) => {
        if (!live) return;
        const work = r?.work ?? { title: null, originalTitle: null, year: null, scene: null, query: null };
        setState({ work, results: r?.results ?? [] });
        onScene(work.scene ?? undefined);
      })
      .catch((e) => live && setMsg((e as Error).message))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference.videoId]);
  if (busy) return <p className="muted small" aria-live="polite">참고 숏츠가 어떤 작품의 장면인지 알아보는 중…</p>;
  if (msg) return <p className="error small">{msg}</p>;
  if (!state) return null;
  const w = state.work;
  return (
    <div className="ref-origin" aria-live="polite">
      {w.title || w.originalTitle ? (
        <p className="small">
          <strong>{w.title ?? w.originalTitle}</strong>
          {w.year ? ` (${w.year})` : ''}
          {w.scene ? ` · “${w.scene}” — 이 장면을 다룬 숏츠 같아요.` : ' — 이 작품을 다룬 숏츠 같아요.'}
        </p>
      ) : (
        <p className="muted small">제목과 설명만으로는 어떤 작품인지 알아보지 못했어요.</p>
      )}
      {state.results.length ? (
        <>
          <p className="muted small">퍼블릭 도메인 원본 후보예요. 숏츠 편집본이 아닌 원본 영화를 가져와서 써요.</p>
          <ul className="pd-results">
            {state.results.map((r) => (
              <li key={`${r.source}-${r.id}`}>
                {r.thumb ? <img src={r.thumb} alt="" loading="lazy" /> : <div className="thumb" />}
                <div className="info">
                  <strong>{r.title}</strong>
                  <span className="muted small">{[r.year, r.creator, r.license, r.duration ? mmss(r.duration) : ''].filter(Boolean).join(' · ')}</span>
                </div>
                <a className="button ghost" href={r.sourceUrl} target="_blank" rel="noreferrer">보기</a>
                <button
                  type="button"
                  aria-label={`${r.title} 원본 가져오기`}
                  disabled={taken.includes(r.id)}
                  onClick={async () => {
                    try {
                      onPick(await api.pdImport(r.source, r.id));
                      setTaken((t) => [...t, r.id]);
                    } catch (e) {
                      setMsg((e as Error).message);
                    }
                  }}
                >
                  {taken.includes(r.id) ? '가져오는 중' : '원본 가져오기'}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : w.title || w.originalTitle ? (
        <p className="muted small">퍼블릭 도메인 원본을 찾지 못했어요. 원본을 직접 구했다면 위 “파일 올리기”로 올려 주세요.</p>
      ) : null}
    </div>
  );
};

export const ReferencePicker: React.FC<{ value?: Reference; onChange: (r?: Reference) => void; onPick: (it: LibraryItem) => void; onScene: (scene?: string) => void }> = ({ value, onChange, onPick, onScene }) => {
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
      <p className="muted small">잘 되는 숏츠를 하나 고르면 어떤 작품의 장면인지 알아보고 퍼블릭 도메인 원본을 찾아 줘요. 화면 구성 단계에서는 이 숏츠를 옆에 띄워 놓고 맞출 수 있어요. 숏츠 영상 자체는 내려받지 않아요.</p>
      {value ? (
        <div className="ref-picked">
          {value.thumb ? <img src={value.thumb} alt="" /> : null}
          <span>
            참고: {value.title} <span className="muted small">· {value.channel} · {views(value.views)}</span>
          </span>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              onChange(undefined);
              onScene(undefined);
            }}
          >
            빼기
          </button>
        </div>
      ) : null}
      {value ? <OriginalFinder reference={value} onPick={onPick} onScene={onScene} /> : null}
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
