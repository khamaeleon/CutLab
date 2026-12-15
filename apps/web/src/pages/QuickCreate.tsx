import React, { useEffect, useState } from 'react';
import { api, BUSY, fileUrl, STATUS_LABEL, type Detail, type LibraryItem } from '../api';

export const QuickCreate: React.FC<{ id?: string }> = ({ id }) => {
  const [item, setItem] = useState<LibraryItem | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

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
    setBusy(true); setError(''); setItem(null);
    try { setItem(await api.uploadToLibrary(file)); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); input.value = ''; }
  };
  const start = async () => {
    if (!item || item.status !== 'ready') return;
    setBusy(true); setError('');
    try {
      const project = await api.quick(item.id);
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
  const working = !!status && BUSY.includes(status);
  return (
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
        {item && <p role="status">{item.title} · {item.status === 'ready' ? '준비 완료' : item.status === 'error' ? item.error ?? '영상 처리 실패' : '영상 준비 중…'}</p>}
        <p className="muted small">원본 대사 중심, 짧은 구절 자막, 검은 배경을 적용해요. AI 분석과 음성 생성에 API 비용이 발생할 수 있어요. 업로드한 원본을 기준으로 제작해 주세요.</p>
        <button className="primary" disabled={busy || item?.status !== 'ready'} onClick={() => void start()}>바로 만들기</button>
      </> : !detail ? <p role="status">프로젝트 불러오는 중…</p> : <>
        <p role="status">{STATUS_LABEL[detail.project.status]}{status === 'rendering' ? ' · ' + (detail.project.renderProgress ?? 0) + '%' : ''}</p>
        {working && <progress aria-label="제작 진행" {...(status === 'rendering' ? { value: detail.project.renderProgress ?? 0, max: 100 } : {})} />}
        {status === 'done' && <video className="quick-result" controls src={fileUrl(id, 'output.mp4')} />}
        {!working && <div className="quick-actions">
          {status === 'done' && <a className="button primary" href={fileUrl(id, 'output.mp4')} download="cutlab-story.mp4">영상 저장</a>}
          {detail.timeline && <a className="button" href={'#/studio/' + encodeURIComponent(id)}>제목·자막 편집</a>}
          {status === 'error' && <button disabled={busy} onClick={() => void retry()}>다시 시도</button>}
          <a className="button" href="#/quick">새 영상 만들기</a>
        </div>}
      </>}
      {(error || item?.error || detail?.project.error) && <p className="error" role="alert">{error || item?.error || detail?.project.error}</p>}
    </section>
  );
};
