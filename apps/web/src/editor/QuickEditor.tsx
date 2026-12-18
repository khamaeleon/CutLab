import React, { useMemo, useState } from 'react';
import { layoutY, stripEmphasis, type Layout, type Timeline } from '@cutlab/core';
import { buildSubtitles } from '@cutlab/templates/src/fit';
import { api, fileUrl, type Detail } from '../api';
import { ScreenSettings } from '../new/ScreenSettings';

/**
 * 바로 만들기 완료 화면에서 영상 옆에 여는 간단한 편집기: 제목 두 줄·자막 글, 색상·글꼴·크기·위치를 고친다.
 * 고친 내용은 왼쪽 미리보기(QuickPreview)에 바로 보이고, 저장하면 타임라인을 저장·확정하고 다시 렌더링한다(시간·구간은 편집실에서).
 */
export const QuickEditor: React.FC<{
  id: string;
  detail: Detail;
  /** 고치는 중인 타임라인(왼쪽 미리보기와 함께 쓴다) */
  draft: Timeline;
  onChange: (t: Timeline) => void;
  onRendering: () => void;
  onClose: () => void;
}> = ({ id, detail, draft, onChange, onRendering, onClose }) => {
  const original = detail.timeline!;
  const { title } = draft;
  const overrides = draft.subtitleOverrides ?? {};
  const layout = draft.layout;
  const setTitle = (v: [string, string]) => onChange({ ...draft, title: v });
  const setOverrides = (v: Record<string, string>) => onChange({ ...draft, subtitleOverrides: v });
  const setLayout = (v: Layout | undefined) => onChange({ ...draft, layout: v });
  // 최하단 작품 제목: 글이 있으면 보이고(showBottom), 비우면 숨긴다
  const bottomTitle = layout?.showBottom ? draft.workTitle : '';
  const setBottomTitle = (v: string) => {
    const { showBottom: _, ...rest } = layout ?? {};
    const next = v.trim() ? { ...rest, showBottom: true } : rest;
    onChange({ ...draft, workTitle: v, layout: Object.keys(next).length ? next : undefined });
  };
  const [tab, setTab] = useState<'text' | 'style'>('text');
  // 지금 적용되는 색(제목·강조, 대사·내레이션 구별 표시용)
  const eff = layoutY(draft.format, layout, draft.editingPreset);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // 고치기 전 자막(원래 글)과 지금 보이는 글
  const base = useMemo(() => buildSubtitles({ ...original, subtitleOverrides: {} }, detail.utterances ?? []).filter((c) => c.id), [original, detail.utterances]);
  const changed = title[0] !== original.title[0] || title[1] !== original.title[1]
    || JSON.stringify(overrides) !== JSON.stringify(original.subtitleOverrides ?? {})
    || JSON.stringify(layout ?? {}) !== JSON.stringify(original.layout ?? {})
    || draft.workTitle !== original.workTitle
    || JSON.stringify(draft.workLogo ?? null) !== JSON.stringify(original.workLogo ?? null)
    || JSON.stringify(draft.branding ?? null) !== JSON.stringify(original.branding ?? null);

  const setCue = (cueId: string, text: string, baseText: string) => {
    const next = { ...overrides };
    if (text === baseText) delete next[cueId];
    else next[cueId] = text;
    setOverrides(next);
  };
  const save = async () => {
    setBusy(true); setError('');
    try {
      await api.saveTimeline(id, draft);
      await api.confirm(id);
      await api.render(id);
      onRendering();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <aside className="quick-editor" aria-label="제목·자막 편집">
      <div className="quick-editor-head">
        <h2>제목·자막 편집</h2>
        <button type="button" className="ghost" onClick={onClose} disabled={busy}>닫기</button>
      </div>
      <div className="capcut-inspector-tabs" role="tablist" aria-label="편집 항목">
        {([['text', '글 내용'], ['style', '색상·폰트·위치']] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {tab === 'style' ? <div className="quick-style">
        {/* 편집실 「화면 구성」과 같은 도구(배경색·글자 색·글꼴·크기). 위치는 편집실처럼 미리보기에서 끈다 */}
        <ScreenSettings compact format={original.format} layout={layout} onChange={setLayout} disabled={busy} />
        <p className="muted small">위치는 왼쪽 미리보기에서 제목·자막을 눌러 위아래로 끌어 옮겨요(↑↓ 10px, Shift+↑↓ 50px). 영상은 '영상 ↕' 손잡이로 옮겨요.</p>
      </div> : <>
      <section className="quick-text-group">
        <h3><span className="quick-swatch" style={{ background: eff.titleColor }} />제목</h3>
        <input aria-label="제목" value={title[0]} disabled={busy} onChange={(e) => setTitle([e.target.value, title[1]])} />
      </section>
      <section className="quick-text-group">
        <h3><span className="quick-swatch" style={{ background: eff.accentColor }} />강조 제목 <small className="muted">제목 아래 줄, 강조 색으로 보여요</small></h3>
        <input aria-label="강조 제목" value={stripEmphasis(title[1])} disabled={busy} onChange={(e) => setTitle([title[0], e.target.value.trim() ? `[${e.target.value.replace(/[[\]]/g, '')}]` : ''])} />
      </section>
      <section className="quick-text-group">
        <h3><span className="quick-swatch" style={{ background: eff.bottomColor }} />작품 제목 <small className="muted">영상 최하단 · 비우면 숨겨요</small></h3>
        {draft.workLogo && layout?.showBottom ? (
          <div className="work-title-pick">
            <span className="work-title-logo"><img src={fileUrl(id, draft.workLogo.file)} alt="작품 로고" /></span>
            <button type="button" className="ghost" disabled={busy} onClick={() => onChange({ ...draft, workLogo: undefined })}>로고 대신 글자로</button>
          </div>
        ) : null}
        <input aria-label="작품 제목" value={bottomTitle} maxLength={40} placeholder="드라마·영화 제목" disabled={busy} onChange={(e) => setBottomTitle(e.target.value)} />
        {!draft.workLogo && original.workLogo && layout?.showBottom ? (
          <button type="button" className="ghost" disabled={busy} onClick={() => onChange({ ...draft, workLogo: original.workLogo })}>작품 로고로 되돌리기</button>
        ) : null}
      </section>
      {draft.branding ? (
        <section className="quick-text-group">
          <h3>채널 오프닝·엔딩 <small className="muted">{draft.branding.name}</small></h3>
          <label className="check"><input type="checkbox" checked={draft.branding.intro} disabled={busy} onChange={(e) => onChange({ ...draft, branding: { ...draft.branding!, intro: e.target.checked } })} /> 오프닝(훅 뒤 필름 띠 + 코너 배지)</label>
          <label className="check"><input type="checkbox" checked={draft.branding.endCard} disabled={busy} onChange={(e) => onChange({ ...draft, branding: { ...draft.branding!, endCard: e.target.checked } })} /> 엔딩 카드(마지막 3초 좋아요·구독)</label>
        </section>
      ) : null}
      {([['dialogue', '대사 자막', eff.dialogueColor], ['narration', '내레이션 자막', eff.subtitleColor]] as const).map(([kind, label, color]) => {
        const cues = base.filter((c) => (c.kind ?? 'dialogue') === kind);
        return (
          <section key={kind} className="quick-text-group">
            <h3><span className="quick-swatch" style={{ background: color }} />{label} <small className="muted">{cues.length}개 · 비우면 그 자막을 숨겨요</small></h3>
            {cues.length ? <ol className="quick-editor-cues">
              {cues.map((c, i) => (
                <li key={c.id}>
                  <span className="muted small">{fmt(c.start)}</span>
                  <textarea aria-label={`${label} ${i + 1}`} rows={1} value={overrides[c.id!] ?? c.text} disabled={busy} onChange={(e) => setCue(c.id!, e.target.value, c.text)} />
                </li>
              ))}
            </ol> : <p className="muted small">없어요.</p>}
          </section>
        );
      })}
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="quick-editor-actions">
        <button type="button" className="primary" disabled={!changed || busy} onClick={() => void save()}>{busy ? '다시 만드는 중…' : '저장하고 다시 렌더링'}</button>
        <a className="button ghost" href={'#/studio/' + encodeURIComponent(id)}>편집실에서 자세히</a>
      </div>
    </aside>
  );
};

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
