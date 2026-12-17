import React, { useEffect, useState } from 'react';
import { QUICK_GUIDE } from '@cutlab/core';
import { CapcutDraftButton } from '../editor/CapcutExport';
import { api, BUSY, fileUrl, STATUS_LABEL, type Detail, type LibraryItem } from '../api';

export const QuickCreate: React.FC<{ id?: string }> = ({ id }) => {
  const [item, setItem] = useState<LibraryItem | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [music, setMusic] = useState<File | null>(null);
  const [fileSize, setFileSize] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        if (id) {
          const data = await api.get(id);
          if (cancelled) return;
          setDetail(data);
          if (BUSY.includes(data.project.status)) timer = setTimeout(poll, 1200);
        } else if (item && item.status !== 'ready' && item.status !== 'error') {
          const found = (await api.library()).find((x) => x.id === item.id);
          if (cancelled) return;
          if (!found) { setError('업로드한 영상을 찾을 수 없어요.'); return; }
          setItem(found);
          if (found.status !== 'ready' && found.status !== 'error') timer = setTimeout(poll, 1200);
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    };
    void poll();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [id, item?.id, item?.status, refresh]);

  const upload = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true); setError(''); setItem(null); setPct(0); setProcessing(false); setFileSize(file.size);
    try { setItem(await api.uploadToLibrary(file, (r) => setPct(Math.round(r * 100)), (st) => setProcessing(st === 'processing'))); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); setPct(null); input.value = ''; }
  };
  const start = async () => {
    if (!item || item.status !== 'ready') return;
    setBusy(true); setError('');
    try {
      const project = await api.quick(item.id, music ?? undefined);
      location.hash = '#/quick/' + encodeURIComponent(project.id);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const retry = async () => {
    if (!id) return;
    setBusy(true); setError('');
    try {
      await api.retry(id);
      setDetail(null);
      setRefresh((n) => n + 1);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const status = detail?.project.status;
  const queued = status === 'rendering' && !!detail?.project.renderQueue;
  const working = !!status && BUSY.includes(status);
  return (
    <div className="quick-layout">
    <section className="quick-create">
      <h1>원터치로 바로 만들기</h1>
      <p className="muted">원본 영상을 올리면 장면 분석, 대본, 음성, 자막, 렌더링까지 자동으로 진행해요.</p>
      {!id ? <>
        <label className="drop source-drop quick-upload">
          <input type="file" accept="video/*,.mov,.mp4,.mkv,.webm" hidden disabled={busy} onChange={(e) => void upload(e.currentTarget)} />
          <span className="source-upload-icon" aria-hidden="true">↑</span>
          <strong>{busy ? '업로드 중…' : '영상 파일 선택'}</strong>
          <small>MP4, MOV, MKV, WEBM</small>
        </label>
        {pct !== null ? <UploadProgress label={processing ? '올린 영상 확인 중…' : `올리는 중 · ${pct}% · ${mb(fileSize * pct / 100)} / ${mb(fileSize)}`} value={processing ? undefined : pct} />
          : item && item.status !== 'ready' && item.status !== 'error' ? <UploadProgress label={`${item.title} · 영상 준비 중…`} />
          : item && <p role="status">{item.title} · {item.status === 'ready' ? '준비 완료' : item.error ?? '영상 처리 실패'}</p>}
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
        <p className="muted small">오른쪽 규칙대로 장면을 고르고 편집해요. AI 분석과 음성 생성에 API 비용이 발생할 수 있어요. 업로드한 원본을 기준으로 제작해 주세요.</p>
        <button className="primary" disabled={busy || item?.status !== 'ready'} onClick={() => void start()}>바로 만들기</button>
      </> : !detail ? <p role="status">프로젝트 불러오는 중…</p> : <>
        <p role="status">{STATUS_LABEL[detail.project.status]}{status === 'rendering' ? (queued ? ` · 대기 중 · ${detail.project.renderQueue}번째` : ' · ' + (detail.project.renderProgress ?? 0) + '%') : ''}</p>
        {working && <progress aria-label="제작 진행" {...(status === 'rendering' && !queued ? { value: detail.project.renderProgress ?? 0, max: 100 } : {})} />}
        {status === 'done' && <video className="quick-result" controls src={fileUrl(id, 'output.mp4')} />}
        {!working && <div className="quick-actions">
          {status === 'done' && <a className="button primary" href={fileUrl(id, 'output.mp4')} download="cutlab-story.mp4">영상 저장</a>}
          {detail.timeline && <a className="button" href={'#/studio/' + encodeURIComponent(id)}>제목·자막 편집</a>}
          {detail.timeline && <CapcutDraftButton id={id} />}
          {status === 'error' && <button disabled={busy} onClick={() => void retry()}>다시 시도</button>}
          <a className="button" href="#/quick">새 영상 만들기</a>
        </div>}
      </>}
      {(error || item?.error || detail?.project.error) && <p className="error" role="alert">{error || item?.error || detail?.project.error}</p>}
    </section>
    <QuickGuide />
    </div>
  );
};

const mb = (bytes: number) => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)}GB` : `${Math.round(bytes / 1024 ** 2)}MB`;

/** 업로드 상태바. value가 없으면 끝을 모르는 진행(처리 중)으로 보여 준다. */
const UploadProgress: React.FC<{ label: string; value?: number }> = ({ label, value }) => (
  <div className="upload-progress">
    <p role="status">{label}</p>
    <progress aria-label="업로드 진행" {...(value === undefined ? {} : { value, max: 100 })} />
  </div>
);

/** 바로 만들기에 적용되는 규칙(보기 전용). 내용은 @cutlab/core의 QUICK_GUIDE로, AI 지시와 같은 기준이다. */
const QuickGuide: React.FC = () => (
  <aside className="quick-guide" aria-labelledby="quick-guide-title">
    <h2 id="quick-guide-title">적용되는 편집 규칙</h2>
    <p className="muted small">바로 만들기를 누르면 아래 규칙으로 만들어요.</p>
    {QUICK_GUIDE.map((section) => (
      <section key={section.heading} className="quick-guide-section">
        <h3>{section.heading}</h3>
        <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
      </section>
    ))}
  </aside>
);
