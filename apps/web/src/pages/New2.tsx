import React, { useEffect, useState } from 'react';
import type { StyleRecipe } from '@cutlab/core';
import { api, type LibraryItem } from '../api';
import { RecipeCard } from '../new2/RecipeCard';
import { ReferenceStyle } from '../new2/ReferenceStyle';

const STEPS = ['영상·참고', '편집안', '확인'];

/** 단계별 만들기 2: 내 영상 + 참고 숏츠 스타일 레시피 → 편집안(검토 화면) → 편집실·렌더 */
export const New2: React.FC = () => {
  const [item, setItem] = useState<LibraryItem | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [music, setMusic] = useState<File | null>(null);
  const [recipe, setRecipe] = useState<StyleRecipe | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // 업로드 뒤 영상 준비(변환)가 끝날 때까지 기다린다.
  useEffect(() => {
    if (!item || item.status === 'ready' || item.status === 'error') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const found = (await api.library()).find((x) => x.id === item.id);
        if (!cancelled) found ? setItem(found) : setError('업로드한 영상을 찾을 수 없어요.');
      } catch (e) { if (!cancelled) setError((e as Error).message); }
    }, 1200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [item]);

  const upload = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true); setError(''); setItem(null); setPct(0); setProcessing(false);
    try { setItem(await api.uploadToLibrary(file, (r) => setPct(Math.round(r * 100)), (st) => setProcessing(st === 'processing'))); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); setPct(null); input.value = ''; }
  };
  const make = async () => {
    if (!item || item.status !== 'ready' || !recipe) return;
    setBusy(true); setError('');
    try {
      const project = await api.quick(item.id, music ?? undefined, recipe);
      location.hash = '#/p/' + encodeURIComponent(project.id);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const ready = item?.status === 'ready';

  return (
    <div className="n2">
      <header className="n2-head">
        <h1>단계별 만들기 2</h1>
        <p className="muted">내 영상을 올리고 따라 할 참고 숏츠를 고르면, 그 흐름과 느낌으로 편집안을 만들어요.</p>
        <ol className="n2-steps" aria-label="진행 단계">
          {STEPS.map((s, i) => <li key={s} className={i === 0 ? 'on' : ''} aria-current={i === 0 ? 'step' : undefined}>{i + 1}. {s}</li>)}
        </ol>
      </header>
      <div className="n2-body">
        <section className="card n2-mine" aria-label="내 영상">
          <h3>내 영상</h3>
          <label className="drop source-drop quick-upload">
            <input type="file" accept="video/*,.mov,.mp4,.mkv,.webm" hidden disabled={busy} onChange={(e) => void upload(e.currentTarget)} />
            <span className="source-upload-icon" aria-hidden="true">↑</span>
            <strong>{pct !== null ? (processing ? '처리 중…' : `올리는 중 · ${pct}%`) : '영상 파일 선택'}</strong>
            <small>MP4, MOV, MKV, WEBM</small>
          </label>
          {item && <p role="status">{item.title} · {ready ? '준비 완료' : item.status === 'error' ? item.error ?? '영상 처리 실패' : '영상 준비 중…'}</p>}
          <div className="quick-music">
            <span className="quick-music-label">배경음악 <small className="muted">(선택)</small></span>
            {music ? <span className="quick-music-file">
              <span>{music.name}</span>
              <button type="button" disabled={busy} onClick={() => setMusic(null)}>빼기</button>
            </span> : <label className="button quick-music-pick">
              <input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac" hidden disabled={busy} aria-label="배경음악 파일" onChange={(e) => { setMusic(e.currentTarget.files?.[0] ?? null); e.currentTarget.value = ''; }} />
              음악 파일 선택
            </label>}
          </div>
          <p className="muted small">편집안을 만든 뒤 검토 화면에서 장면과 자막을 확인하고 렌더링해요. AI 분석·음성 생성에 API 비용이 들 수 있어요.</p>
          <button className="primary" disabled={busy || !ready || !recipe} onClick={() => void make()}>편집안 만들기</button>
          {!recipe && <p className="muted small">오른쪽에서 참고 숏츠를 골라 주세요.</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </section>
        <div className="n2-side">
          <ReferenceStyle onRecipe={setRecipe} />
          {recipe && <RecipeCard recipe={recipe} onChange={setRecipe} />}
        </div>
      </div>
    </div>
  );
};
