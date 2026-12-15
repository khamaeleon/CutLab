import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import {
  FORMATS, TARGETS, canRender, checkGuardrails, fitToNarration, markEdited, narrationSeconds, segmentDuration, totalDuration,
  type FormatId, type GuardrailRule, type Segment, type Timeline,
} from '@cutlab/core';
import { Short } from '@cutlab/templates/src/Short';
import { buildSubtitles, findTextOverflow } from '@cutlab/templates/src/fit';
import type { ShortProps } from '@cutlab/templates/src/types';
import { api, BUSY, fileUrl, sfxUrl, STATUS_LABEL, type Detail, type VoiceOptions } from '../api';
import { NarrationModeControl, StylePanel } from '../new/StylePanel';
import { DEFAULT_STYLE, EMOTIONS, layoutY, type Layout, type Style } from '@cutlab/core';
import { GuardrailPanel } from '../editor/GuardrailPanel';
import { MetadataPanel } from '../editor/MetadataPanel';
import { SegmentList } from '../editor/SegmentList';
import { ExtrasPanel } from '../editor/ExtrasPanel';
import { LayoutMock } from '../new/LayoutMock';
import { FocusPicker } from '../new/FocusPicker';
import { BackgroundPicker, TextColors, TextTypography } from '../new/ScreenControls';
import { LayoutTemplates } from '../new/LayoutTemplates';

import { QaPanel } from '../editor/QaPanel';
import { ThumbnailPanel } from '../editor/ThumbnailPanel';
import { UploadPanel } from '../editor/UploadPanel';
import { TranslatePanel } from '../editor/TranslatePanel';
import { FinalTimeline, type EditorTool } from '../editor/FinalTimeline';

export const Editor: React.FC<{ id: string; reviewMode?: boolean }> = ({ id, reviewMode = false }) => {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [draft, setDraft] = useState<Timeline | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceOptions, setVoiceOptions] = useState<VoiceOptions | null>(null);
  const [voiceStyle, setVoiceStyle] = useState<Style | null>(null);
  const [activeTool, setActiveTool] = useState<EditorTool>(reviewMode ? 'summary' : 'text');
  // 오디오 칸을 열면 성우 목록을 불러와 지금 성우 이름을 보여 준다.
  useEffect(() => {
    if (activeTool === 'audio' && !voiceOptions) api.voices().then(setVoiceOptions).catch(() => undefined);
  }, [activeTool, voiceOptions]);
  const [textInspectorTab, setTextInspectorTab] = useState<'text' | 'position' | 'color'>('text');
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const player = useRef<PlayerRef>(null);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  useEffect(() => {
    const timer = window.setInterval(() => {
      const time = (player.current?.getCurrentFrame() ?? 0) / 30;
      setPlayhead((current) => Math.abs(current - time) > 0.2 ? time : current);
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

  const apply = useCallback((d: Detail) => {
    setDetail(d);
    setDraft(d.timeline);
    setDirty(false);
  }, []);

  const load = useCallback(() => api.get(id).then(apply).catch((e) => setError(e.message)), [id, apply]);
  useEffect(() => {
    void load();
  }, [load]);

  const status = detail?.project.status;
  useEffect(() => {
    if (!status || !BUSY.includes(status) || dirty) return;
    const t = setInterval(() => {
      api
        .get(id)
        .then((d) => {
          if (dirtyRef.current) return; // 편집 중에 도착한 응답이 편집을 덮어쓰지 않게
          if (d.project.status !== status || status === 'rendering') apply(d);
          else setDetail(d);
        })
        .catch(() => undefined);
    }, 2000);
    return () => clearInterval(t);
  }, [id, status, dirty, apply]);

  const fitted = useMemo(() => (draft ? fitToNarration(draft) : null), [draft]);
  const props: ShortProps | null = useMemo(() => {
    if (!fitted) return null;
    const t = fitted.timeline;
    const audioSrcs: Record<string, string> = {};
    for (const s of t.segments) if (s.type !== 'dialogue' && s.audio) audioSrcs[s.id] = fileUrl(id, s.audio.file);
    const sfxSrcs: ShortProps['sfxSrcs'] = {};
    for (const s of t.segments) for (const x of s.sfx ?? []) sfxSrcs[x.name] = sfxUrl(x.name);
    return {
      timeline: t, videoSrc: fileUrl(id, 'proxy.mp4'), audioSrcs, subtitles: buildSubtitles(t, detail?.utterances ?? []),
      sfxSrcs, channel: detail?.channel,
    };
  }, [fitted, id, detail?.utterances, detail?.channel]);

  const issues = useMemo(
    () =>
      fitted && props
        ? checkGuardrails(fitted.timeline, {
            recentFormats: detail?.recentFormats ?? [],
            overflow: fitted.overflow,
            utterances: detail?.utterances ?? [],
            textOverflow: findTextOverflow(fitted.timeline, props.subtitles),
          })
        : [],
    [fitted, props, detail?.recentFormats, detail?.utterances],
  );

  const run = async (fn: () => Promise<Detail | unknown>) => {
    setError('');
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'project' in r) apply(r as Detail);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const edit = (patch: Partial<Timeline>) => {
    if (!draft) return;
    setDraft(markEdited({ ...draft, ...patch }));
    setDirty(true);
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    await run(() => api.saveTimeline(id, draft));
    setSaving(false);
  };

  if (error && !detail) return <p className="error">{error}</p>;
  if (!detail) return <p className="muted">불러오는 중…</p>;
  const p = detail.project;

  if (!draft || !fitted || !props) {
    return (
      <section className="card progress">
        <h2>{p.work.title || '새 숏츠'}</h2>
        <p className={`status ${p.status}`}>{STATUS_LABEL[p.status]}</p>
        {p.status === 'setup' || ((p.status === 'suggesting' || !p.work.title) && p.status !== 'error') ? (
          <a className="button primary" href={`#/new/${encodeURIComponent(id)}`}>설정 이어서 하기</a>
        ) : p.status === 'error' ? (
          <>
            <p className="error">{p.error}</p>
            <button className="primary" onClick={() => run(async () => (await api.retry(id), api.get(id)))}>다시 시도</button>
          </>
        ) : (
          <p className="muted">초안을 만드는 중이에요. 1~3분 정도 걸려요.</p>
        )}
      </section>
    );
  }

  const t = fitted.timeline;
  const total = totalDuration(t);
  const coverage = total ? narrationSeconds(t) / total : 0;
  const busy = BUSY.includes(p.status);
  const renderable = !dirty && !busy && canRender(t, issues);
  const starts = t.segments.reduce<number[]>((acc, s, i) => [...acc, i ? acc[i - 1] + segmentDuration(t.segments[i - 1]) : 0], []);
  const selectedSegment = draft.segments.find((segment) => segment.id === selectedSegmentId) ?? null;
  /** 플레이어의 현재 위치(완성본 시각)를 원본 클립 시각으로 바꾼다. */
  const sourceTimeNow = () => {
    const now = (player.current?.getCurrentFrame() ?? 0) / 30;
    const i = Math.max(0, starts.findIndex((s, k) => now >= s && (k === starts.length - 1 || now < starts[k + 1])));
    const seg = t.segments[i];
    if (!seg) return null;
    return seg.type === 'freeze' ? seg.src : Math.min(seg.src[1], seg.src[0] + (now - (starts[i] ?? 0)));
  };

  const selectTimelineItem = (tool: EditorTool, segmentId: string | null, time: number) => {
    setActiveTool(tool);
    setSelectedSegmentId(segmentId);
    setSelectedCueId(null);
    setPlayhead(time);
    player.current?.seekTo(Math.round(time * 30));
  };
  const selectedCue = props.subtitles.find((cue) => cue.id === selectedCueId)
    ?? props.subtitles.find((cue) => selectedSegmentId && cue.id?.startsWith(selectedSegmentId + ':'))
    ?? props.subtitles[0];
  const editCue = (id: string, text: string | undefined) => {
    const overrides = { ...(draft.subtitleOverrides ?? {}) };
    if (text === undefined) delete overrides[id];
    else overrides[id] = text;
    edit({ subtitleOverrides: overrides });
  };
  const addReferenceCue = () => {
    const start = Math.min(Math.max(0, playhead), Math.max(0, total - 0.1));
    const end = Math.min(total, start + 2);
    if (end <= start) return;
    const id = 'custom-' + crypto.randomUUID();
    edit({ customSubtitles: [...(draft.customSubtitles ?? []), { id, start, end, text: '새 자막' }] });
    setSelectedCueId(id);
  };
  const customCue = draft.customSubtitles?.find((cue) => cue.id === selectedCue?.id);
  const changeCustomCueTime = (key: 'start' | 'end', value: number) => {
    if (!customCue || !Number.isFinite(value)) return;
    const start = key === 'start' ? Math.max(0, Math.min(value, customCue.end - 0.1)) : customCue.start;
    const end = key === 'end' ? Math.min(total, Math.max(customCue.start + 0.1, value)) : customCue.end;
    edit({ customSubtitles: draft.customSubtitles?.map((cue) => cue.id === customCue.id ? { ...cue, start, end } : cue) });
  };
  const referenceLayoutControls = (
    <div className="reference-layout-controls">
      <label><input type="checkbox" checked={draft.layout?.showTitle !== false} onChange={(e) => edit({ layout: { ...draft.layout, showTitle: e.target.checked } })} /> 제목 표시</label>
      <label><input type="checkbox" checked={draft.layout?.showSubtitles !== false} onChange={(e) => edit({ layout: { ...draft.layout, showSubtitles: e.target.checked } })} /> 자막 표시</label>
      {([
        ['titleSize', '제목 크기', 24, 180, 92],
        ['subtitleSize', '자막 크기', 18, 120, 64],
        ['titleDy', '제목 세로 위치', -1200, 1200, 0],
        ['subtitleDy', '자막 세로 위치', -1200, 1200, 0],
        ['videoDy', '영상 세로 위치', -1200, 1200, 0],
      ] as const).map(([key, label, min, max, fallback]) => (
        <label className="field" key={key}>
          <span>{label} · {draft.layout?.[key] ?? fallback}</span>
          <input type="range" min={min} max={max} value={draft.layout?.[key] ?? fallback}
            onChange={(e) => edit({ layout: { ...draft.layout, [key]: Number(e.target.value) } })} />
        </label>
      ))}
    </div>
  );
  const updateSegment = (segment: Segment) => edit({ segments: draft.segments.map((item) => item.id === segment.id ? segment : item) });
  const segmentList = (
    <SegmentList
      segments={draft.segments}
      narrationMode={draft.narrationMode}
      selectedId={selectedSegmentId ?? undefined}
      onSelect={setSelectedSegmentId}
      onChange={(segments: Segment[]) => edit({ segments })}
      onSeek={(sec) => { setPlayhead(sec); player.current?.seekTo(Math.round(sec * 30)); }}
      outputStart={(i) => starts[i] ?? 0}
    />
  );

  const tools: Array<{ id: EditorTool; label: string; icon: string }> = reviewMode ? [
    { id: 'summary', label: '영상 미리보기', icon: '▣' },
    { id: 'video', label: '클립 구성', icon: '▧' },
    { id: 'captions', label: '자막·텍스트', icon: 'Aa' },
    { id: 'layout', label: '설정 요약', icon: '◇' },
  ] : [
    { id: 'video', label: '미디어', icon: '▧' },
    { id: 'text', label: '텍스트', icon: 'T' },
    { id: 'audio', label: '오디오', icon: '♫' },
    { id: 'effects', label: '효과', icon: '✦' },
    { id: 'captions', label: '자막', icon: 'CC' },
  ];
  const toolLabel = tools.find((tool) => tool.id === activeTool)?.label ?? (activeTool === 'quality' ? '검수' : '텍스트');
  const startVoiceEdit = async () => {
    setVoiceOpen(true);
    setVoiceStyle(p.style ?? DEFAULT_STYLE);
    setVoiceOptions(await api.voices().catch(() => null));
  };
  const selectedSourceLabel = selectedSegment
    ? selectedSegment.type === 'freeze'
      ? `정지 화면 · ${selectedSegment.dur.toFixed(1)}초`
      : `${selectedSegment.src[0].toFixed(1)}초–${selectedSegment.src[1].toFixed(1)}초`
    : '타임라인에서 클립을 선택하세요';

  return (
    <div className={'capcut-editor' + (reviewMode ? ' review-c' : '')}>
      <header className="capcut-editor-toolbar">
        <div className="capcut-project-name">
          <a href="#/list" className="capcut-back" aria-label="만든 숏츠로">‹</a>
          <a href="#/" className="capcut-editor-logo" aria-label="CutLab 홈">Cut<b>Lab</b></a>
          <span className="capcut-toolbar-divider" />
          <span className="capcut-project-folder" aria-hidden="true">▱</span>
          <div>
            <strong>{reviewMode ? '최종 확인' : p.work.title || '제목 없는 숏츠'}</strong>
            <span>{reviewMode ? '초안 내용을 확인하고 수정해 주세요' : draft.editingPreset ? '참고 스타일 · 편집실' : '6단계 · 최종 편집'} · {STATUS_LABEL[p.status]}{p.status === 'rendering' ? ` ${p.renderProgress ?? 0}%` : ''}</span>
          </div>
        </div>
        <div className="capcut-save-status" aria-live="polite">☁ {dirty ? '수정 중' : '저장됨'}</div>
        <div className="capcut-toolbar-actions">
          {p.status === 'error' && !dirty ? <button type="button" onClick={() => run(async () => (await api.retry(id), api.get(id)))}>다시 시도</button> : null}
          <button type="button" onClick={() => { setActiveTool('video'); player.current?.play(); }}>▶ 미리보기</button>
          <button type="button" onClick={() => setActiveTool('quality')}>최종 검수</button>
          <button type="button" onClick={save} disabled={!dirty || saving || busy}>{saving ? '저장 중…' : '변경 저장'}</button>
          <button type="button" onClick={() => run(() => api.confirm(id))} disabled={dirty || busy || draft.confirmed}>확정</button>
          <button type="button" className="primary" disabled={!renderable} onClick={() => run(async () => (await api.render(id), api.get(id)))}>
            {p.status === 'rendering' ? '렌더링 중…' : '렌더링'}
          </button>
          {p.status === 'done' ? <a className="button" href={fileUrl(id, 'output.mp4')} download={`${p.work.title}.mp4`}>다운로드</a> : null}
        </div>
      </header>

      <div className="capcut-workspace">
        <nav className="capcut-tool-rail" aria-label="편집 도구">
          {tools.map((tool) => (
            <button key={tool.id} type="button" className={activeTool === tool.id ? 'active' : ''} onClick={() => setActiveTool(tool.id)} aria-pressed={activeTool === tool.id}>
              <b aria-hidden="true">{tool.icon}</b><span>{tool.label}</span>
            </button>
          ))}
        </nav>

        <section className="capcut-preview-panel" aria-label="최종 영상 미리보기">
          <div className="capcut-preview-heading">
            <strong>미리보기</strong>
            <span>9:16 · 1080 × 1920</span>
          </div>
          <div className="capcut-preview-stage">
            <div className="capcut-player-wrap">
              <Player
                ref={player}
                component={Short as unknown as React.FC<Record<string, unknown>>}
                inputProps={props as unknown as Record<string, unknown>}
                durationInFrames={Math.max(1, Math.ceil(total * 30))}
                compositionWidth={1080}
                compositionHeight={1920}
                fps={30}
                controls
                style={{ width: '100%', aspectRatio: '9 / 16' }}
              />
            </div>
          </div>
          <div className="capcut-preview-footer">
            <span>{total.toFixed(1)}초 · {Math.round(p.costUsd * 1450).toLocaleString()}원</span>
            <label>목표 길이
              <select aria-label="목표 길이" value={target ?? draft.targetSec ?? p.targetSec ?? 60} onChange={(event) => setTarget(Number(event.target.value))} disabled={busy}>
                {TARGETS.map((item) => <option key={item.sec} value={item.sec}>{item.label}</option>)}
              </select>
            </label>
          </div>
          {target && target !== (draft.targetSec ?? p.targetSec ?? 60) ? (
            <div className="capcut-regenerate">
              <button type="button" onClick={() => run(async () => (await api.regenerate(id, target), setTarget(null), api.get(id)))} disabled={busy || dirty}>이 길이로 다시 만들기</button>
              <span>다시 만들면 현재 편집 내용이 새 AI 초안으로 바뀝니다.</span>
            </div>
          ) : null}
        </section>

        <aside className="capcut-inspector" aria-label="선택 요소 설정">
          <div className="capcut-inspector-heading">
            <strong>선택 요소</strong>
            <span>{activeTool === 'video' || activeTool === 'audio' || activeTool === 'captions' ? selectedSegment?.id ?? '—' : toolLabel}</span>
          </div>
          <div className="capcut-inspector-body">
            {activeTool === 'summary' && (
              <section className="c-summary">
                <h3>주요 설정</h3>
                {([
                  ['작품 제목', p.work.title || draft.workTitle, 'text'],
                  ['영상 형식', FORMATS[draft.format].label, 'text'],
                  ['영상 길이', total.toFixed(1) + '초 · 클립 ' + draft.segments.length + '개', 'video'],
                  ['나레이션', draft.narrationMode === 'caption' ? '자막만' : '음성·자막', 'audio'],
                ] as const).map(([label, value, tool]) => (
                  <div className="c-summary-row" key={label}>
                    <strong>{label}</strong><span>{value}</span>
                    <button type="button" onClick={() => setActiveTool(tool)}>수정</button>
                  </div>
                ))}
                <div className="c-summary-cost"><span>현재 AI 비용</span><strong>약 {Math.round(p.costUsd * 1450).toLocaleString()}원</strong></div>
              </section>
            )}

            {activeTool === 'video' ? (
              <>
                <InspectorCard title="영상 클립" note={selectedSourceLabel} className="inspector-list">{segmentList}</InspectorCard>
                <InspectorCard title="영상 포커스" note="영상 칸에 보여 줄 부분을 골라요"><FocusEditor t={t} videoSrc={fileUrl(id, 'proxy.mp4')} onChange={edit} /></InspectorCard>
              </>
            ) : null}

            {activeTool === 'text' ? (
              <>
                <div className="capcut-inspector-tabs" role="tablist" aria-label="텍스트 설정">
                  {([['text', '텍스트'], ['position', '위치'], ['color', '색상·글꼴']] as const).map(([tab, label]) => (
                    <button key={tab} type="button" role="tab" aria-selected={textInspectorTab === tab} className={textInspectorTab === tab ? 'active' : ''} onClick={() => setTextInspectorTab(tab)}>{label}</button>
                  ))}
                </div>
                {textInspectorTab === 'text' ? (
                  <>
                    <InspectorCard title="텍스트 내용" note="강조할 단어는 [대괄호]로 감싸요">
                      <label className="field"><span>제목 1줄</span><input aria-label="제목 1줄" value={draft.title[0]} onChange={(event) => edit({ title: [event.target.value, draft.title[1]] })} /></label>
                      <label className="field"><span>제목 2줄 ([강조])</span><input aria-label="제목 2줄" value={draft.title[1]} onChange={(event) => edit({ title: [draft.title[0], event.target.value] })} /></label>
                      {!draft.editingPreset && <label className="field"><span>하단 제목</span><input aria-label="하단 제목" value={draft.workTitle} onChange={(event) => edit({ workTitle: event.target.value })} /></label>}
                    </InspectorCard>
                    <InspectorCard title="화면 형식">
                      <label className="field"><span>형식</span><select aria-label="포맷" value={draft.format} onChange={(event) => edit({ format: event.target.value as FormatId })}>{Object.entries(FORMATS).map(([key, format]) => <option key={key} value={key}>{format.label}</option>)}</select></label>
                      {p.formatReason ? <p className="muted small">AI 추천 이유: {p.formatReason}</p> : null}
                    </InspectorCard>
                  </>
                ) : null}
                {textInspectorTab === 'position' ? (
                  <>
                    <InspectorCard title="위치·배치" note={draft.editingPreset ? undefined : '텍스트를 끌어 옮기거나, 선택한 뒤 ↑↓로 미세 조정해요'}>
                      {draft.editingPreset ? referenceLayoutControls : <div className="inspector-mock"><LayoutMock format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} title={draft.title} bottom={draft.workTitle} width={220} /></div>}
                    </InspectorCard>
                    <InspectorCard title="영상 포커스" note="영상 칸에 보여 줄 부분을 골라요"><FocusEditor t={t} videoSrc={fileUrl(id, 'proxy.mp4')} onChange={edit} /></InspectorCard>
                    <InspectorCard title="저장한 화면 구성"><LayoutTemplates collapsed layout={draft.layout} onApply={(layout) => edit({ layout })} /></InspectorCard>
                  </>
                ) : null}
                {textInspectorTab === 'color' ? (
                  <>
                    <InspectorCard title="배경색"><BackgroundPicker format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} /></InspectorCard>
                    <InspectorCard title="글자 색" className="screen-text-group"><TextColors format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} typography={false} /></InspectorCard>
                    <InspectorCard title="글꼴·크기" className="screen-text-group screen-type-group"><TextTypography format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} /></InspectorCard>
                    <button type="button" className="ghost inspector-reset" disabled={busy || !draft.layout} onClick={() => edit({ layout: undefined })}>기본값으로 되돌리기</button>
                  </>
                ) : null}
              </>
            ) : null}

            {activeTool === 'audio' ? (
              <>
                <InspectorCard title="나레이션 방식"><NarrationModeControl value={draft.narrationMode} onChange={(narrationMode) => edit({ narrationMode })} disabled={busy} /></InspectorCard>
                <InspectorCard title="성우·감정" className="style-settings-pane" extra={!voiceOpen ? <button type="button" className="ghost" disabled={busy} onClick={() => void startVoiceEdit()}>🎙️ 성우·감정 바꾸기</button> : null}>
                  {voiceOpen && voiceStyle ? (
                    <>
                      <StylePanel style={voiceStyle} options={voiceOptions} onChange={setVoiceStyle} showGeneration={false} />
                      <button type="button" className="primary inspector-apply" disabled={busy || dirty} title={dirty ? '먼저 변경 저장을 눌러 주세요' : undefined} onClick={() => run(async () => { const updated = await api.updateStyle(id, { voice: voiceStyle.voice ?? null, emotion: voiceStyle.emotion } as Partial<Style>); setVoiceOpen(false); return updated; })}>성우 적용</button>
                    </>
                  ) : <p className="muted small">지금 성우: {(p.style?.voice ? voiceOptions?.voices.find((v) => v.id === p.style?.voice)?.label ?? p.style.voice.replace(/^el:/, '') : '기본 성우')} · 감정 {EMOTIONS[p.style?.emotion ?? 'auto']?.label ?? '자동'}</p>}
                </InspectorCard>
                {selectedSegment && selectedSegment.type !== 'dialogue' ? (
                  <InspectorCard title={`선택한 구간 대본 · ${selectedSegment.id}`}>
                    <label className="field"><span className="sr-only">선택한 구간 대본 · {selectedSegment.id}</span><textarea rows={6} value={selectedSegment.narration ?? ''} onChange={(event) => updateSegment({ ...selectedSegment, narration: event.target.value })} /></label>
                    <label className="inspector-check"><input type="checkbox" checked={draft.narrationMode === 'caption' || !!selectedSegment.narrationMuted} disabled={busy || draft.narrationMode === 'caption'} onChange={(event) => updateSegment({ ...selectedSegment, narrationMuted: event.target.checked })} /> 이 구간은 음성 없이 자막만</label>
                  </InspectorCard>
                ) : null}
                <InspectorCard title="구간 목록" className="inspector-list">{segmentList}</InspectorCard>
              </>
            ) : null}

            {activeTool === 'captions' ? (
              <>
                {reviewMode && <div className="c-review-title-edit">
                  <h3>제목 편집</h3>
                  <label className="field"><span>제목 1줄</span><input value={draft.title[0]} onChange={(e) => edit({ title: [e.target.value, draft.title[1]] })} /></label>
                  <label className="field"><span>제목 2줄</span><input value={draft.title[1]} onChange={(e) => edit({ title: [draft.title[0], e.target.value] })} /></label>
                </div>}
                <h3>자막·원본 대사</h3>
                {draft.editingPreset && selectedCue?.id ? (
                  <>
                    <label className="field">
                      <span>자막 구절 선택</span>
                      <select aria-label="자막 구절 선택" value={selectedCue.id} onChange={(event) => {
                        const cue = props.subtitles.find((item) => item.id === event.target.value);
                        setSelectedCueId(event.target.value);
                        if (cue) { setPlayhead(cue.start); player.current?.seekTo(Math.round(cue.start * 30)); }
                      }}>
                        {props.subtitles.map((cue) => <option key={cue.id} value={cue.id}>{cue.start.toFixed(1)}초 · {cue.text.replace(/[\[\]]/g, '').slice(0, 28) || '(빈 자막)'}</option>)}
                      </select>
                    </label>
                    <label className="field"><span>선택한 자막 내용</span>
                      <textarea aria-label="선택한 자막 내용" rows={3} value={selectedCue.text}
                        onChange={(event) => editCue(selectedCue.id!, event.target.value)} />
                    </label>
                    <p className="muted small">[강조할 단어]처럼 대괄호를 넣으면 컬러로 표시해요. 내용을 비우면 해당 자막이 숨겨져요.</p>
                    <button type="button" className="ghost" onClick={() => editCue(selectedCue.id!, undefined)}>이 자막을 원래대로</button>
                    {customCue && <>
                      {(['start', 'end'] as const).map((key) => <label className="field" key={key}>
                        <span>{key === 'start' ? '시작' : '끝'} 시간(초)</span>
                        <input type="number" min={0} max={total} step="0.1" value={Number(customCue[key].toFixed(2))}
                          onChange={(e) => changeCustomCueTime(key, Number(e.target.value))} />
                      </label>)}
                      <button type="button" className="ghost" onClick={() => {
                        const overrides = { ...(draft.subtitleOverrides ?? {}) };
                        delete overrides[customCue.id];
                        edit({ customSubtitles: draft.customSubtitles?.filter((cue) => cue.id !== customCue.id), subtitleOverrides: overrides });
                        setSelectedCueId(null);
                      }}>추가한 자막 삭제</button>
                    </>}
                  </>
                ) : selectedSegment && !draft.editingPreset ? (
                  <InspectorCard title={`선택한 구간 자막 · ${selectedSegment.id}`} note="비우면 인식된 대사가 자막으로 나와요">
                    <label className="field"><span className="sr-only">선택한 구간 자막 · {selectedSegment.id}</span><textarea rows={4} value={selectedSegment.caption ?? ''} placeholder="비우면 인식된 대사가 자막으로 나와요" onChange={(event) => updateSegment({ ...selectedSegment, caption: event.target.value || undefined })} /></label>
                  </InspectorCard>
                ) : <p className="muted small">타임라인에서 자막이나 원본 대사 클립을 선택하세요.</p>}
                {draft.editingPreset && <button type="button" className="ghost" onClick={addReferenceCue}>재생 위치에 자막 추가</button>}
                {!draft.editingPreset && <InspectorCard title="구간 목록" className="inspector-list">{segmentList}</InspectorCard>}
              </>
            ) : null}

            {activeTool === 'effects' ? <><h3>댓글 카드·효과</h3><ExtrasPanel t={draft} onChange={edit} disabled={busy} /></> : null}

            {activeTool === 'layout' ? (
              <>
                <InspectorCard title="화면 구성" note={draft.editingPreset ? undefined : '제목·자막·하단 제목을 끌어 옮기거나 선택한 뒤 ↑↓로 미세 조정해요'}>
                  {draft.editingPreset ? referenceLayoutControls : <div className="inspector-mock"><LayoutMock format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} title={draft.title} bottom={draft.workTitle} width={180} /></div>}
                </InspectorCard>
                <InspectorCard title="배경색"><BackgroundPicker format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} /></InspectorCard>
                <InspectorCard title="글자 색" className="screen-text-group"><TextColors format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} typography={false} /></InspectorCard>
                <InspectorCard title="글꼴·크기" className="screen-text-group screen-type-group"><TextTypography format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} /></InspectorCard>
                <InspectorCard title="영상 포커스" note="영상 칸에 보여 줄 부분을 골라요"><FocusEditor t={t} videoSrc={fileUrl(id, 'proxy.mp4')} onChange={edit} /></InspectorCard>
                <InspectorCard title="저장한 화면 구성"><LayoutTemplates collapsed layout={draft.layout} onApply={(layout) => edit({ layout })} /></InspectorCard>
                <button type="button" className="ghost inspector-reset" disabled={busy || !draft.layout} onClick={() => edit({ layout: undefined })}>기본으로 되돌리기</button>
              </>
            ) : null}

            {activeTool === 'quality' ? (
              <>
                <h3>최종 점검</h3>
                <GuardrailPanel issues={issues} timeline={t} coverage={coverage} onOverride={(rule: GuardrailRule) => run(() => api.override(id, rule))} disabled={dirty || busy} />
                {p.status === 'done' || detail.qa ? <QaPanel qa={detail.qa} disabled={busy || p.status !== 'done'} onRerun={() => run(async () => (await api.qa(id), api.get(id)))} onSeek={(sec) => player.current?.seekTo(Math.round(sec * 30))} /> : <p className="muted small">렌더링 후 자동 검수가 진행돼요.</p>}
                {error ? <p className="error">{error}</p> : null}
                {p.status === 'error' && p.error ? <p className="error">{p.error}</p> : null}
              </>
            ) : null}
          </div>
        </aside>
      </div>

      <FinalTimeline timeline={t} selectedSegmentId={selectedSegmentId} playhead={playhead} zoom={timelineZoom} onZoom={setTimelineZoom} onSelect={selectTimelineItem} />

      <details className="capcut-more-tools">
        <summary>썸네일·업로드·번역·작품 정보</summary>
        <div className="capcut-more-grid">
          <ThumbnailPanel id={id} t={t} has={!!detail.hasThumbnail} disabled={busy || dirty} sourceTimeNow={sourceTimeNow} onDone={() => void load()} />
          {p.status === 'done' ? <UploadPanel id={id} metadata={detail.metadata} sources={p.sources} upload={p.upload} qa={detail.qa} onDone={() => void load()} /> : null}
          <TranslatePanel id={id} disabled={busy || dirty} from={p.translatedFrom} />
          <MetadataPanel metadata={detail.metadata} sources={p.sources} />
        </div>
      </details>
    </div>
  );
};

/** 전체 포커스 + 구간별 포커스(구간 포커스가 있으면 그 구간은 그것을 쓴다). */
const FocusEditor: React.FC<{ t: Timeline; videoSrc: string; onChange: (patch: Partial<Timeline>) => void }> = ({ t, videoSrc, onChange }) => {
  const [segId, setSegId] = React.useState('');
  const [cw, ch] = [t.source.crop[2], t.source.crop[3]];
  const H = layoutY(t.format, t.layout).videoH;
  const global: [number, number] = [t.layout?.focusX ?? 0.5, t.layout?.focusY ?? 0.5];
  const seg = t.segments.find((s) => s.id === segId);
  const setGlobal = ([x, y]: [number, number]) => {
    const next: Layout = { ...(t.layout ?? {}), focusX: x, focusY: y };
    if (x === 0.5) delete next.focusX;
    if (y === 0.5) delete next.focusY;
    onChange({ layout: Object.keys(next).length ? next : undefined });
  };
  const setSeg = (focus: [number, number] | undefined) =>
    onChange({
      segments: t.segments.map((s) => {
        if (s.id !== segId) return s;
        const effect = { ...(s.effect ?? {}) };
        if (focus) effect.focus = focus;
        else delete effect.focus;
        const { effect: _e, ...rest } = s;
        return (Object.keys(effect).length ? { ...rest, effect } : rest) as Segment;
      }),
    });
  const startOf = (s: Segment) => (s.type === 'freeze' ? s.src : s.src[0]);
  return (
    <div className="focus-edit">
      <div>
        <p className="small muted">영상 전체</p>
        <FocusPicker label="영상 포커스" src={videoSrc} time={startOf(t.segments[0] ?? ({ type: 'freeze', src: 0 } as Segment))} cw={cw} ch={ch} W={1080} H={H} focus={global} onChange={setGlobal} width={220} />
      </div>
      <div>
        <label className="field">
          <span>구간별 포커스</span>
          <select aria-label="포커스 구간" value={segId} onChange={(e) => setSegId(e.target.value)}>
            <option value="">구간 고르기</option>
            {t.segments.map((s, i) => (
              <option key={s.id} value={s.id}>
                {i + 1}. {s.type === 'dialogue' ? '대사' : s.type === 'freeze' ? '정지' : '내레이션'}
                {s.effect?.focus ? ' · 포커스 지정' : ''}
              </option>
            ))}
          </select>
        </label>
        {seg ? (
          <>
            <FocusPicker key={seg.id} label="구간 포커스" src={videoSrc} time={startOf(seg)} cw={cw} ch={ch} W={1080} H={H} focus={seg.effect?.focus ?? global} onChange={setSeg} width={220} />
            <button type="button" className="ghost" disabled={!seg.effect?.focus} onClick={() => setSeg(undefined)}>전체 포커스 따르기</button>
          </>
        ) : (
          <p className="muted small">인물이 구간마다 다른 쪽에 있으면 구간을 골라 따로 맞춰요.</p>
        )}
      </div>
    </div>
  );
};

/** 편집기 오른쪽 칸의 카드(단계별 화면의 카드와 같은 모양). */
const InspectorCard: React.FC<{ title: string; note?: string; extra?: React.ReactNode; className?: string; children?: React.ReactNode }> = ({ title, note, extra, className, children }) => (
  <section className={`inspector-card ${className ?? ''}`}>
    <div className="inspector-card-head">
      <h4>{title}</h4>
      {extra}
    </div>
    {note ? <p className="muted small inspector-card-note">{note}</p> : null}
    {children}
  </section>
);
