import React, { useState } from 'react';
import type { FormatId, Layout } from '@cutlab/core';
import { LayoutMock } from './LayoutMock';
import { FocusPicker } from './FocusPicker';
import { LAYOUT_BASE, layoutY } from '@cutlab/core';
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
  onLayout: (l: Layout | undefined) => void;
}> = ({ step, clips, items, reference, work, target, style, options, costKrw, status, onLayout }) => {
  const [fmt, setFmt] = useState<FormatId>('story-recap');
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
        <LayoutMock
          format={fmt}
          layout={style.layout}
          onChange={onLayout}
          title={[work.title || '제목 첫 줄', '[강조] 둘째 줄']}
          bottom={work.title}
          cover={
            firstItem?.status === 'ready' ? (
              // 포커스가 그대로 보이도록 실제 장면을 cover + object-position으로
              <video
                className="lm-cover"
                src={`${libraryFileUrl(firstItem.id, 'preview.mp4')}#t=${first!.start}`}
                muted
                preload="metadata"
                playsInline
                style={{ objectFit: 'cover', objectPosition: `${(style.layout?.focusX ?? 0.5) * 100}% ${(style.layout?.focusY ?? 0.5) * 100}%`, width: '100%', height: '100%' }}
              />
            ) : first ? (
              <Frame item={firstItem} at={first.start} className="lm-cover" />
            ) : (
              <div className="pv-frame empty lm-cover" />
            )
          }
        />
        <div className="pv-focus">
          <span className="small">영상 포커스 <span className="muted">— 흰 창을 끌어 보여 줄 부분을 골라요</span></span>
          <FocusPicker
            label="영상 포커스"
            src={firstItem?.status === 'ready' ? libraryFileUrl(firstItem.id, 'preview.mp4') : undefined}
            time={first?.start}
            cw={firstItem?.width || 1920}
            ch={firstItem?.height || 1080}
            W={1080}
            H={layoutY(fmt, style.layout).videoH ?? LAYOUT_BASE[fmt].videoH}
            focus={[style.layout?.focusX ?? 0.5, style.layout?.focusY ?? 0.5]}
            onChange={([x, y]) => {
              const next: Layout = { ...(style.layout ?? {}), focusX: x, focusY: y };
              if (x === 0.5) delete next.focusX;
              if (y === 0.5) delete next.focusY;
              onLayout(Object.keys(next).length ? next : undefined);
            }}
          />
        </div>
        <div className="pv-layout-foot">
          <span className="muted small">글자를 끌어 위치 조정 · {targetLabel(target)}</span>
          <button type="button" className="link small" aria-label="글자 위치 기본으로" onClick={() => onLayout(undefined)} disabled={!style.layout}>기본 위치</button>
        </div>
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

      <section className={on(5)}>
        <h4>예상 비용</h4>
        <p data-testid="preview-cost">약 {costKrw.toLocaleString()}원</p>
      </section>
    </aside>
  );
};
