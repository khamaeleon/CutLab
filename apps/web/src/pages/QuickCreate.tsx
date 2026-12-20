import React, { useEffect, useState } from 'react';
import { FUN_GUIDE, QUICK_GUIDE, QUOTES_GUIDE, SCENES_GUIDE, VIDEO_CATEGORIES, type VideoCategory } from '@cutlab/core';
import { CapcutDraftButton } from '../editor/CapcutExport';
import { QuickEditor } from '../editor/QuickEditor';
import { QuickPreview } from '../editor/QuickPreview';
import { UploadInfo } from '../editor/UploadInfo';
import { WorkTitlePicker, type WorkPick } from '../new/WorkTitlePicker';
import type { Timeline } from '@cutlab/core';
import { api, BUSY, fileUrl, libraryFileUrl, STATUS_LABEL, type Detail, type LibraryItem, type Project, type ProjectStatus } from '../api';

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
  const [workTitle, setWorkTitle] = useState('');
  const [workPick, setWorkPick] = useState<WorkPick | null>(null);
  const [category, setCategory] = useState<VideoCategory>('recap');
  const [editing, setEditing] = useState(false);
  /** 편집기에서 고치는 중인 타임라인(미리보기에 바로 반영) */
  const [draft, setDraft] = useState<Timeline | null>(null);
  /** 다시 렌더링할 때마다 올려 새 영상을 불러온다(같은 주소라 캐시되지 않게) */
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        if (id) {
          const data = await api.get(id);
          if (cancelled) return;
          setDetail(data);
          if (inProgress(data.project)) timer = setTimeout(poll, 1200);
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
      const project = await api.quick(item.id, music ?? undefined, undefined, workTitle, workPick ? { mediaType: workPick.mediaType, id: workPick.id } : undefined, category);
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
  /** 편집기에서 다시 렌더링을 시작했으면 상태가 바뀔 때까지 잠깐 기다렸다가 진행 화면으로 돌아간다. */
  const rerendered = async () => {
    if (!id) return;
    setEditing(false);
    for (let i = 0; i < 20; i++) {
      const d = await api.get(id).catch(() => null);
      if (d && d.project.status !== 'done') { setDetail(d); break; }
      await new Promise((r) => setTimeout(r, 300));
    }
    setVersion((v) => v + 1);
    setRefresh((n) => n + 1);
  };
  const status = detail?.project.status;
  const working = !!detail && inProgress(detail.project);
  return (
    <div className={`quick-layout ${id ? 'single' : ''}`}>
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
        {pct === null && item?.status === 'ready' && <video className="quick-uploaded" src={libraryFileUrl(item.id, 'preview.mp4')} controls muted playsInline preload="metadata" aria-label={`${item.title} 미리보기`} />}
        <fieldset className="quick-category" disabled={busy}>
          <legend>영상 종류</legend>
          <div className="quick-category-options">
            {VIDEO_CATEGORIES.map((c) => (
              <label key={c.id} className={`quick-category-option${category === c.id ? ' selected' : ''}${c.ready ? '' : ' soon'}`}>
                <input type="radio" name="quick-category" value={c.id} checked={category === c.id} disabled={!c.ready} onChange={() => setCategory(c.id)} />
                <strong>{c.label}</strong>
                <small>{c.desc}</small>
              </label>
            ))}
          </div>
        </fieldset>
        <WorkTitlePicker value={workTitle} onChange={setWorkTitle} pick={workPick} onPick={setWorkPick} disabled={busy} />
        <div className="quick-music">
          <span className="quick-music-label">배경음악 <small className="muted">(선택 · 안 올리면 어울리는 곡을 자동으로 만들어요)</small></span>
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
        {working ? <QuickSteps project={detail.project} /> : status === 'done' ? (
          <div className={`quick-done ${editing ? 'editing' : ''}`}>
            <div className="quick-done-main">
              {editing && draft ? <QuickPreview id={id} detail={detail} draft={draft} onLayout={(layout) => setDraft({ ...draft, layout })} />
                : <video key={version} className="quick-result" controls src={fileUrl(id, 'output.mp4') + (version ? `?v=${version}` : '')} />}
              {detail.project.musicError && <p className="muted small">배경음악을 만들지 못해 음악 없이 만들었어요 · {detail.project.musicError}</p>}
              <div className="quick-actions">
                <a className="button primary" href={fileUrl(id, 'output.mp4')} download="cutlab-story.mp4">영상 저장</a>
                {detail.timeline && <button type="button" aria-pressed={editing} onClick={() => { setDraft(detail.timeline); setEditing((v) => !v); }}>제목·자막 편집</button>}
                {detail.timeline && <CapcutDraftButton id={id} />}
              </div>
              {!editing && <UploadInfo key={id} id={id} metadata={detail.metadata} />}
            </div>
            {editing && draft && <QuickEditor id={id} detail={detail} draft={draft} onChange={setDraft} onRendering={() => void rerendered()} onClose={() => setEditing(false)} />}
          </div>
        ) : <>
          <p role="status">{STATUS_LABEL[detail.project.status]}</p>
          <div className="quick-actions">
            {detail.timeline && <a className="button" href={'#/studio/' + encodeURIComponent(id)}>제목·자막 편집</a>}
            {status === 'error' && <button disabled={busy} onClick={() => void retry()}>다시 시도</button>}
          </div>
        </>}
      </>}
      {(error || item?.error || detail?.project.error) && <p className="error" role="alert">{error || item?.error || detail?.project.error}</p>}
    </section>
    {!id && <QuickGuide sections={category === 'quotes' ? QUOTES_GUIDE : category === 'scenes' ? SCENES_GUIDE : category === 'fun' ? FUN_GUIDE : QUICK_GUIDE} />}
    </div>
  );
};

/** 진행 중인지: 작업 상태이거나, 바로 만들기가 단계 사이(초안 → 배경음악·렌더링)에 잠깐 머무는 경우 */
const inProgress = (p: Project) => BUSY.includes(p.status) || (p.status === 'draft' && !p.error);

type Step = { key: string; label: string; weight: number; statuses: ProjectStatus[] };
const STEPS: Step[] = [
  { key: 'prep', label: '영상 준비', weight: 10, statuses: ['uploaded', 'preprocessing'] },
  { key: 'stt', label: '대사 인식', weight: 20, statuses: ['transcribing'] },
  { key: 'analyze', label: '장면 분석·대본', weight: 20, statuses: ['analyzing'] },
  { key: 'voice', label: '내레이션 음성', weight: 15, statuses: ['voicing'] },
  { key: 'music', label: '배경음악 만들기', weight: 10, statuses: ['composing'] },
  { key: 'render', label: '영상 렌더링', weight: 25, statuses: ['rendering'] },
];

/** 단계 목록과 전체 진행률. 렌더링만 실제 %가 있고, 나머지 단계는 끝난 단계 비중으로 센다. */
export function quickProgress(p: Project): { steps: Array<Step & { state: 'done' | 'active' | 'todo'; pct?: number }>; total: number } {
  const steps = STEPS.filter((s) => s.key !== 'music' || p.autoMusic);
  // 초안은 음성 다음, 배경음악(만들 차례면)이나 렌더링 바로 앞
  const waitingMusic = p.autoMusic && !p.music && !p.musicError;
  const status: ProjectStatus = p.status === 'draft' ? (waitingMusic ? 'composing' : 'rendering') : p.status;
  const current = Math.max(0, steps.findIndex((s) => s.statuses.includes(status)));
  const sum = steps.reduce((t, s) => t + s.weight, 0);
  const renderPct = status === 'rendering' && p.status === 'rendering' && !p.renderQueue ? p.renderProgress ?? 0 : 0;
  let done = 0;
  const out = steps.map((s, i) => {
    if (i < current) { done += s.weight; return { ...s, state: 'done' as const }; }
    if (i > current) return { ...s, state: 'todo' as const };
    done += (s.weight * (s.key === 'render' ? renderPct : 0)) / 100;
    return { ...s, state: 'active' as const, ...(s.key === 'render' && { pct: renderPct }) };
  });
  return { steps: out, total: Math.min(99, Math.round((done / sum) * 100)) };
}

const QuickSteps: React.FC<{ project: Project }> = ({ project }) => {
  const { steps, total } = quickProgress(project);
  return (
    <div className="quick-steps">
      <p role="status" className="quick-steps-total"><strong>{total}%</strong> · {steps.find((s) => s.state === 'active')?.label ?? '준비'} 진행 중</p>
      <progress aria-label="제작 진행" value={total} max={100} />
      <ol className="quick-step-list">
        {steps.map((s) => (
          <li key={s.key} className={`quick-step ${s.state}`}>
            <span className="quick-step-mark" aria-hidden="true">{s.state === 'done' ? '✓' : s.state === 'active' ? '●' : '○'}</span>
            <span className="quick-step-label">{s.label}</span>
            <span className="quick-step-state">
              {s.state === 'active' && <span className="quick-dots" aria-hidden="true"><i /><i /><i /></span>}
              {s.state === 'done' ? '완료' : s.state === 'todo' ? '대기' : s.key === 'render' && project.renderQueue ? `대기열 ${project.renderQueue}번째` : s.pct !== undefined ? `${s.pct}%` : '진행 중'}
            </span>
          </li>
        ))}
      </ol>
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
const QuickGuide: React.FC<{ sections: typeof QUICK_GUIDE }> = ({ sections }) => (
  <aside className="quick-guide" aria-labelledby="quick-guide-title">
    <h2 id="quick-guide-title">적용되는 편집 규칙</h2>
    <p className="muted small">바로 만들기를 누르면 아래 규칙으로 만들어요.</p>
    <div className="quick-guide-cols">
      {sections.map((section) => (
        <section key={section.heading} className="quick-guide-section">
          <h3>{section.heading}</h3>
          <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
      ))}
    </div>
  </aside>
);
