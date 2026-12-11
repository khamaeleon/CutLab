import React, { useEffect, useRef, useState } from 'react';
import type { FormatId } from '@cutlab/core';
import { LayoutMock } from './LayoutMock';
import { libraryFileUrl } from '../api';
import { EMOTIONS, PERSPECTIVES, targetLabel, type Style } from '@cutlab/core';
import { clock, filmstripUrl, mmss, type Clip, type LibraryItem, type Reference, type VoiceOptions } from '../api';

const FRAMES = 20;
const range = (c: Clip) => `${clock(c.start)} – ${clock(c.end)}`;

/** 필름스트립에서 해당 시각에 가장 가까운 한 장을 잘라 보여 준다. */
const Frame: React.FC<{ item?: LibraryItem; at: number; className?: string }> = ({ item, at, className }) => {
  if (!item || item.status !== 'ready') return <div className={`pv-frame empty ${className ?? ''}`} />;
  const i = Math.min(FRAMES - 1, Math.max(0, Math.floor((at / Math.max(0.1, item.duration)) * FRAMES)));
  return (
    <div
      className={`pv-frame ${className ?? ''}`}
      style={{ backgroundImage: `url(${filmstripUrl(item.id)})`, backgroundSize: `${FRAMES * 100}% 100%`, backgroundPosition: `${(i / (FRAMES - 1)) * 100}% 0` }}
    />
  );
};

export type PreviewWork = { title: string; year: string; director: string; characters: string; synopsis: string; prompt: string };

/** 단계마다 고른 내용을 오른쪽에 모아 보여 준다. 지금 단계 구역은 강조. */
export const WizardPreview: React.FC<{
  step: number;
  clips: Clip[];
  items: LibraryItem[];
  reference?: Reference;
  work: PreviewWork;
  target: number;
  style: Style;
  options: VoiceOptions | null;
  costKrw: number;
  status?: string;
  format: FormatId;
  onFormat: (f: FormatId) => void;
}> = ({ step, clips, items, reference, work, target, style, options, costKrw, status, format: fmt, onFormat: setFmt }) => {
  const total = clips.reduce((s, c) => s + Math.max(0, c.end - c.start), 0);
  const first = clips[0];
  const firstItem = first && items.find((i) => i.id === first.libraryId);
  const voice = style.voice ? options?.voices.find((v) => v.id === style.voice)?.label ?? style.voice : '자동';
  const chars = work.characters.split('\n').map((l) => l.split(':')[0].trim()).filter(Boolean);
  const on = (s: number) => (step === s ? 'pv-sec on' : 'pv-sec');
  return (
    <aside className="wizard-preview" aria-label="선택 미리보기">
      <div className="pv-layout">
        <div className="pv-fmt" role="group" aria-label="미리보기 형식">
          <button type="button" className={fmt === 'story-recap' ? 'on' : ''} onClick={() => setFmt('story-recap')}>스토리형</button>
          <button type="button" className={fmt === 'movie-message' ? 'on' : ''} onClick={() => setFmt('movie-message')}>명작 메시지형</button>
        </div>
        <PreviewPlayer clips={clips} items={items} format={fmt} style={style} title={work.title} />
      </div>

      <section className={on(1) + ' ' + (step === 2 ? 'on' : '')}>
        <h4>소스·구간</h4>
        {clips.length ? (
          <ul className="pv-clips">
            {clips.map((c, i) => {
              const it = items.find((x) => x.id === c.libraryId);
              const d = Math.max(0.1, it?.duration ?? c.end);
              return (
                <li key={`${c.libraryId}-${i}`}>
                  <Frame item={it} at={c.start} />
                  <div>
                    <strong>{it?.title ?? '(삭제된 항목)'}</strong>
                    <span className="muted small">{range(c)}</span>
                    <span className="pv-bar" aria-hidden="true">
                      <i style={{ left: `${(c.start / d) * 100}%`, width: `${((c.end - c.start) / d) * 100}%` }} />
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted small">아직 고른 클립이 없어요</p>
        )}
        {clips.length ? <p className="small">합계 {mmss(total)}</p> : null}
        {reference ? (
          <p className="pv-ref small">
            참고: {reference.title} <span className="muted">· {reference.channel}</span>
          </p>
        ) : null}
      </section>

      <section className={on(3)}>
        <h4>작품 정보</h4>
        {status && ['uploaded', 'preprocessing', 'transcribing', 'suggesting'].includes(status) && step >= 3 ? <p className="muted small">AI가 채우는 중…</p> : null}
        <p className="small">
          <strong>{work.title || '—'}</strong>
          {work.year ? ` (${work.year})` : ''}
          {work.director ? ` · ${work.director}` : ''}
        </p>
        {chars.length ? <p className="small muted">등장인물: {chars.join(', ')}</p> : null}
        {work.synopsis ? <p className="small muted pv-clamp">{work.synopsis}</p> : null}
      </section>

      <section className={on(4)}>
        <h4>길이·스타일</h4>
        <dl className="small">
          <dt>길이</dt>
          <dd>{targetLabel(target)}</dd>
          <dt>시각</dt>
          <dd>{style.perspective === 'auto' ? '자동' : PERSPECTIVES[style.perspective]?.label ?? style.perspective}</dd>
          <dt>나레이션</dt>
          <dd>{style.narrationShare === 'auto' ? '자동' : `${Math.round(style.narrationShare * 100)}%`}</dd>
          <dt>성우</dt>
          <dd>{voice}</dd>
          <dt>감정</dt>
          <dd>{style.emotion === 'auto' ? '자동' : EMOTIONS[style.emotion]?.label ?? style.emotion}</dd>
        </dl>
        {work.prompt ? <p className="small muted pv-clamp">“{work.prompt}”</p> : null}
      </section>

      <section className={on(6)}>
        <h4>예상 비용</h4>
        <p data-testid="preview-cost">약 {costKrw.toLocaleString()}원</p>
      </section>
    </aside>
  );
};

/** 오른쪽 9:16 미리보기: 고른 구간을 순서대로 재생한다(화면 구성은 5단계에서 정한 그대로, 보여 주기만). */
const PreviewPlayer: React.FC<{ clips: Clip[]; items: LibraryItem[]; format: FormatId; style: Style; title: string }> = ({ clips, items, format, style, title }) => {
  const video = useRef<HTMLVideoElement>(null);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const pending = useRef<number | null>(null);
  const clip = clips[Math.min(idx, Math.max(0, clips.length - 1))];
  const item = clip && items.find((i) => i.id === clip.libraryId);
  const ready = item?.status === 'ready';
  const total = clips.reduce((s, c) => s + Math.max(0, c.end - c.start), 0);
  const before = clips.slice(0, idx).reduce((s, c) => s + Math.max(0, c.end - c.start), 0);

  // 구간을 바꾸면(재생 중이 아닐 때) 첫 구간 시작 장면을 보여 준다
  useEffect(() => {
    if (playing) return;
    setIdx(0);
    setElapsed(0);
    const v = video.current;
    if (v && clips[0]) v.currentTime = clips[0].start;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clips.map((c) => `${c.libraryId}:${c.start}:${c.end}`).join('|')]);

  // 다음 구간이 같은 영상이면 주소가 그대로라 직접 그 시작으로 옮긴다
  useEffect(() => {
    const v = video.current;
    if (v && playing && clip && (v.currentTime < clip.start || v.currentTime >= clip.end)) v.currentTime = clip.start;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  const toggle = () => {
    const v = video.current;
    if (!v || !clip) return;
    if (playing) {
      v.pause();
      setPlaying(false);
      return;
    }
    if (v.currentTime < clip.start || v.currentTime >= clip.end - 0.05) v.currentTime = clip.start;
    void v.play()?.catch(() => setPlaying(false));
    setPlaying(true);
  };
  /** 전체 미리보기 시간 t초로 옮긴다: 해당 구간을 찾아 그 안의 위치로 이동 */
  const seek = (t: number) => {
    if (!clips.length) return;
    let acc = 0;
    let i = 0;
    for (; i < clips.length - 1; i++) {
      const len = Math.max(0, clips[i].end - clips[i].start);
      if (t < acc + len) break;
      acc += len;
    }
    const target = Math.min(clips[i].end - 0.05, clips[i].start + Math.max(0, t - acc));
    const v = video.current;
    const sameSource = clips[i].libraryId === clip?.libraryId;
    if (v && sameSource) v.currentTime = target;
    else pending.current = target;
    setIdx(i);
    setElapsed(Math.min(total, Math.max(0, t)));
  };
  const [muted, setMuted] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const toggleMute = () => {
    const v = video.current;
    const next = !muted;
    if (v) v.muted = next;
    setMuted(next);
  };
  // 숏츠 화면 전체(제목·자막 포함)를 전체화면으로
  const fullscreen = () => {
    const wrap = bar.current?.closest('.layout-wrap') as HTMLElement | null;
    const mock = wrap?.querySelector('.layout-mock') as HTMLElement | null;
    if (!wrap || !mock) return;
    if (document.fullscreenElement) return void document.exitFullscreen?.();
    // 글자 위치가 px라서 크기를 바꾸지 않고 통째로 키운다
    const r = mock.getBoundingClientRect();
    wrap.style.setProperty('--fs', String(Math.min(screen.height / r.height, screen.width / r.width) * 0.96));
    void wrap.requestFullscreen?.()?.catch(() => undefined);
  };
  const off = !clips.length || !ready;
  const pct = total ? (Math.min(elapsed, total) / total) * 100 : 0;
  // 브라우저 기본 플레이어(2단계 영상)와 같은 배치: 위 줄에 재생·시간·소리·전체화면, 아래 줄에 재생바
  const controls = (
    <div ref={bar} className={`pv-ctl ${playing ? 'playing' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      <div className="pv-row">
        <button type="button" className="pv-btn" aria-label={playing ? '미리보기 일시정지' : '미리보기 재생'} disabled={off} onClick={toggle}>
          {playing ? (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>
          )}
        </button>
        <span className="pv-time num">{clock(elapsed)} / {clock(total)}</span>
        <span className="pv-spacer" />
        <button type="button" className="pv-btn" aria-label={muted ? '소리 켜기' : '소리 끄기'} aria-pressed={muted} disabled={off} onClick={toggleMute}>
          {muted ? (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15 9a4.2 4.2 0 0 1 0 6M17.5 6.5a7.8 7.8 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          )}
        </button>
        <button type="button" className="pv-btn" aria-label="전체화면" disabled={off} onClick={fullscreen}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9.5V5h4.5M14.5 5H19v4.5M19 14.5V19h-4.5M9.5 19H5v-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
        </button>
      </div>
      <input
        type="range"
        className="pv-seek"
        aria-label="미리보기 재생 위치"
        min={0}
        max={Math.max(0.1, total)}
        step={0.1}
        value={Math.min(elapsed, total)}
        disabled={off}
        style={{ '--p': `${pct}%` } as React.CSSProperties}
        onChange={(e) => seek(Number(e.target.value))}
      />
    </div>
  );
  return (
    <div className="pv-player">
      <LayoutMock
        readOnly
        format={format}
        layout={style.layout}
        onChange={() => undefined}
        title={[title || '제목 첫 줄', '[강조] 둘째 줄']}
        bottom={title}
        cover={
          ready ? (
            <video
              ref={video}
              className="lm-cover"
              src={libraryFileUrl(item!.id, 'preview.mp4')}
              preload="metadata"
              playsInline
              muted={muted}
              style={{ objectFit: 'cover', objectPosition: `${(style.layout?.focusX ?? 0.5) * 100}% ${(style.layout?.focusY ?? 0.5) * 100}%`, width: '100%', height: '100%' }}
              onLoadedMetadata={(e) => {
                e.currentTarget.currentTime = pending.current ?? clip.start;
                pending.current = null;
                if (playing) void e.currentTarget.play()?.catch(() => setPlaying(false));
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                setElapsed(before + Math.max(0, v.currentTime - clip.start));
                if (v.currentTime < clip.end) return;
                if (idx < clips.length - 1) setIdx(idx + 1);
                else {
                  v.pause();
                  setPlaying(false);
                  setIdx(0);
                  setElapsed(0);
                  v.currentTime = clips[0].start;
                }
              }}
            />
          ) : (
            <div className="pv-frame empty lm-cover" />
          )
        }
        overlay={controls}
      />
    </div>
  );
};
