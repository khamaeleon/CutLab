import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { brandingSfx } from '@cutlab/templates/src/components/Branding';
import { transitionSfx } from '@cutlab/templates/src/components/Transitions';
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
import { DEFAULT_STYLE, layoutY, type Layout, type Style } from '@cutlab/core';
import { GuardrailPanel } from '../editor/GuardrailPanel';
import { MetadataPanel } from '../editor/MetadataPanel';
import { SegmentList } from '../editor/SegmentList';
import { ExtrasPanel } from '../editor/ExtrasPanel';
import { LayoutMock } from '../new/LayoutMock';
import { FocusPicker } from '../new/FocusPicker';
import { BackgroundPicker, TextColors } from '../new/ScreenControls';

import { QaPanel } from '../editor/QaPanel';
import { CapcutDraftButton, CapcutExport } from '../editor/CapcutExport';
import { ThumbnailPanel } from '../editor/ThumbnailPanel';
import { UploadPanel } from '../editor/UploadPanel';
import { TranslatePanel } from '../editor/TranslatePanel';

export const Review: React.FC<{ id: string }> = ({ id }) => {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [draft, setDraft] = useState<Timeline | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceOptions, setVoiceOptions] = useState<VoiceOptions | null>(null);
  const [voiceStyle, setVoiceStyle] = useState<Style | null>(null);
  const player = useRef<PlayerRef>(null);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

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
    for (const x of [...brandingSfx(t), ...transitionSfx(t)]) sfxSrcs[x.name] = sfxUrl(x.name);
    return {
      timeline: t, videoSrc: fileUrl(id, 'proxy.mp4'), audioSrcs, ...(t.music && { musicSrc: fileUrl(id, t.music.file) }), ...(t.workLogo && { workLogoSrc: fileUrl(id, t.workLogo.file) }), ...(t.workPoster && { workPosterSrc: fileUrl(id, t.workPoster.file) }), ...(t.branding?.logo && { channelLogoSrc: fileUrl(id, t.branding.logo) }), ...(t.branding?.voice && { endCardVoiceSrc: fileUrl(id, t.branding.voice.file) }), ...(t.branding?.outro && { outroSrc: fileUrl(id, t.branding.outro) }), ...(t.branding?.introMusic && { introMusicSrc: fileUrl(id, t.branding.introMusic.file) }), subtitles: buildSubtitles(t, detail?.utterances ?? []),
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
  /** 플레이어의 현재 위치(완성본 시각)를 원본 클립 시각으로 바꾼다. */
  const sourceTimeNow = () => {
    const now = (player.current?.getCurrentFrame() ?? 0) / 30;
    const i = Math.max(0, starts.findIndex((s, k) => now >= s && (k === starts.length - 1 || now < starts[k + 1])));
    const seg = t.segments[i];
    if (!seg) return null;
    return seg.type === 'freeze' ? seg.src : Math.min(seg.src[1], seg.src[0] + (now - (starts[i] ?? 0)));
  };

  return (
    <div className="editor">
      <div className="left">
        <div className="player-wrap">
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
        <p className="muted small">
          {total.toFixed(1)}초 · 비용 약 {Math.round(p.costUsd * 1450).toLocaleString()}원 · {STATUS_LABEL[p.status]}
          {p.status === 'rendering' ? (p.renderQueue ? ` · 대기 중 · ${p.renderQueue}번째` : ` ${p.renderProgress ?? 0}%`) : ''}
        </p>
      </div>

      <div className="right">
        <section className="card head">
          <div className="row">
            <label>
              포맷
              <select aria-label="포맷" value={draft.format} onChange={(e) => edit({ format: e.target.value as FormatId })}>
                {Object.entries(FORMATS).map(([k, f]) => (
                  <option key={k} value={k}>{f.label}</option>
                ))}
              </select>
            </label>
            {p.formatReason ? <span className="muted small">AI 추천 이유: {p.formatReason}</span> : null}
          </div>
          <div className="row">
            <label>
              목표 길이
              <select
                aria-label="목표 길이"
                value={target ?? draft.targetSec ?? p.targetSec ?? 60}
                onChange={(e) => setTarget(Number(e.target.value))}
                disabled={busy}
              >
                {TARGETS.map((x) => (
                  <option key={x.sec} value={x.sec}>{x.label}</option>
                ))}
              </select>
            </label>
            {target && target !== (draft.targetSec ?? p.targetSec ?? 60) ? (
              <>
                <button
                  type="button"
                  onClick={() => run(async () => (await api.regenerate(id, target), setTarget(null), api.get(id)))}
                >
                  이 길이로 다시 만들기
                </button>
                <span className="muted small">지금 편집한 내용은 사라지고 AI가 새로 구성해요</span>
              </>
            ) : null}
          </div>
          <label className="field">
            <span>제목 1줄</span>
            <input aria-label="제목 1줄" value={draft.title[0]} onChange={(e) => edit({ title: [e.target.value, draft.title[1]] })} />
          </label>
          <label className="field">
            <span>제목 2줄 ([강조])</span>
            <input aria-label="제목 2줄" value={draft.title[1]} onChange={(e) => edit({ title: [draft.title[0], e.target.value] })} />
          </label>
        </section>

        <section className="card">
          <NarrationModeControl value={draft.narrationMode} onChange={(narrationMode) => edit({ narrationMode })} disabled={busy} />
          {!voiceOpen ? (
            <button
              type="button"
              className="ghost"
              disabled={busy}
              onClick={async () => {
                setVoiceOpen(true);
                setVoiceStyle(p.style ?? DEFAULT_STYLE);
                setVoiceOptions(await api.voices().catch(() => null));
              }}
            >
              🎙️ 성우·감정 바꾸기
            </button>
          ) : voiceStyle ? (
            <>
              <h3>성우·감정</h3>
              <StylePanel style={voiceStyle} options={voiceOptions} onChange={setVoiceStyle} showGeneration={false} />
              <div className="row">
                <button
                  type="button"
                  disabled={busy || dirty}
                  title={dirty ? '먼저 변경 저장을 눌러 주세요' : undefined}
                  onClick={() =>
                    run(async () => {
                      const d = await api.updateStyle(id, { voice: voiceStyle.voice ?? null, emotion: voiceStyle.emotion } as Partial<Style>);
                      setVoiceOpen(false);
                      return d;
                    })
                  }
                >
                  성우 적용
                </button>
                <span className="muted small">적용하면 내레이션 음성을 새 목소리로 다시 만들어요</span>
              </div>
            </>
          ) : null}
        </section>

        <SegmentList
          segments={draft.segments}
          narrationMode={draft.narrationMode}
          onChange={(segments: Segment[]) => edit({ segments })}
          onSeek={(sec) => player.current?.seekTo(Math.round(sec * 30))}
          outputStart={(i) => starts[i] ?? 0}
        />

        <section className="card">
          <h3>화면 구성</h3>
          <div className="layout-edit">
            <LayoutMock format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} title={draft.title} bottom={draft.workTitle} width={200} />
            <div className="small muted">
              <p>상단 제목·자막·하단 제목을 위아래로 끌어 옮겨요. 선택한 뒤 ↑↓로 10px, Shift+↑↓로 50px씩 움직여요.</p>
              <p>왼쪽 미리보기 영상에 바로 반영돼요.</p>
              <p className="small"><strong>배경색</strong></p>
              <BackgroundPicker format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} />
              <p className="small"><strong>글자 색</strong></p>
              <TextColors format={draft.format} layout={draft.layout} onChange={(layout) => edit({ layout })} />
              <button type="button" className="ghost" disabled={busy || !draft.layout} onClick={() => edit({ layout: undefined })}>기본으로 되돌리기</button>
            </div>
          </div>
          <FocusEditor
            t={draft}
            videoSrc={fileUrl(id, 'proxy.mp4')}
            onChange={edit}
          />
        </section>

        <ExtrasPanel t={draft} onChange={edit} disabled={busy} />

        <GuardrailPanel
          issues={issues}
          timeline={t}
          coverage={coverage}
          onOverride={(rule: GuardrailRule) => run(() => api.override(id, rule))}
          disabled={dirty || busy}
        />

        {error ? <p className="error">{error}</p> : null}
        {(p.status === 'error' || p.status === 'done') && p.error ? <p className="error">{p.error}</p> : null}

        <div className="actions">
          <a className="button" href={`#/studio/${encodeURIComponent(id)}`}>편집실에서 계속 편집</a>
          {p.status === 'error' && !dirty ? (
            <button type="button" onClick={() => run(async () => (await api.retry(id), api.get(id)))}>
              다시 시도
            </button>
          ) : null}
          <button type="button" onClick={save} disabled={!dirty || saving || busy}>
            {saving ? '저장·음성 생성 중…' : '변경 저장'}
          </button>
          <button type="button" onClick={() => run(() => api.confirm(id))} disabled={dirty || busy || draft.confirmed}>
            확정
          </button>
          <button
            type="button"
            className="primary"
            disabled={!renderable}
            onClick={() => run(async () => (await api.render(id), api.get(id)))}
          >
            렌더링
          </button>
          {p.status === 'done' ? (
            <a className="button" href={fileUrl(id, 'output.mp4')} download={`${p.work.title}.mp4`}>
              다운로드
            </a>
          ) : null}
          {p.status === 'done' ? <CapcutExport id={id} title={p.work.title} ready={!!detail.hasCapcut} disabled={busy} onExport={() => run(async () => (await api.exportCapcut(id), api.get(id)))} /> : null}
          {detail.timeline ? <CapcutDraftButton id={id} disabled={busy} /> : null}
        </div>

        {p.status === 'done' || detail.qa ? (
          <QaPanel qa={detail.qa} disabled={busy || p.status !== 'done'} onRerun={() => run(async () => (await api.qa(id), api.get(id)))} onSeek={(sec) => player.current?.seekTo(Math.round(sec * 30))} />
        ) : null}

        <ThumbnailPanel id={id} t={t} has={!!detail.hasThumbnail} disabled={busy || dirty} sourceTimeNow={sourceTimeNow} onDone={() => void load()} />

        {p.status === 'done' ? <UploadPanel id={id} metadata={detail.metadata} sources={p.sources} upload={p.upload} qa={detail.qa} onDone={() => void load()} /> : null}

        <TranslatePanel id={id} disabled={busy || dirty} from={p.translatedFrom} />

        <MetadataPanel metadata={detail.metadata} sources={p.sources} />
      </div>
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
        <p className="small"><strong>영상 포커스</strong> <span className="muted">— 영상 전체에 적용</span></p>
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
