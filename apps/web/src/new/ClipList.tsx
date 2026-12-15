import React, { useEffect, useRef, useState } from 'react';
import { TrimBar } from './TrimBar';
import { filmstripUrl, libraryFileUrl, mmss, type Clip, type LibraryItem } from '../api';

const ClipCard: React.FC<{
  index: number;
  clip: Clip;
  item?: LibraryItem;
  onChange: (c: Clip) => void;
}> = ({ index, clip, item, onChange }) => {
  const video = useRef<HTMLVideoElement>(null);
  const [playhead, setPlayhead] = useState(clip.start);
  // 영상 주소는 처음 구간 시작으로 고정(구간을 바꿀 때마다 다시 불러오지 않게)
  const initialStart = useRef(clip.start);
  const seek = (s: number) => {
    setPlayhead(s);
    if (video.current) video.current.currentTime = s;
  };
  return (
    <div className="clip" data-testid={`clip-${index}`}>
      <div className="clip-head">
        <strong>{index + 1}. {item?.title ?? '(삭제된 항목)'}</strong>
        <span className="muted small">{item ? `전체 ${mmss(item.duration)}` : ''}</span>
      </div>
      {item?.status === 'ready' ? (
        <video
          ref={video}
          src={`${libraryFileUrl(item.id, 'preview.mp4')}#t=${initialStart.current}`}
          controls
          preload="metadata"
          className="clip-video"
          onPlay={(e) => {
            // 구간 밖에서 재생하면 구간 시작으로
            const v = e.currentTarget;
            if (v.currentTime < clip.start || v.currentTime >= clip.end - 0.05) v.currentTime = clip.start;
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            setPlayhead(v.currentTime);
            if (!v.paused && v.currentTime < clip.start - 0.1) v.currentTime = clip.start;
            if (!v.paused && v.currentTime >= clip.end) {
              v.pause();
              v.currentTime = clip.end;
            }
          }}
        />
      ) : (
        <p className="muted small">미리보기를 준비하고 있어요. 준비되면 아래에서 구간을 끌어 정할 수 있어요.</p>
      )}
      {item ? (
        <TrimBar item={item} range={clip} playhead={playhead} onChange={(r) => onChange({ ...clip, ...r })} onSeek={seek} />
      ) : null}
    </div>
  );
};

export const ClipList: React.FC<{ clips: Clip[]; items: LibraryItem[]; onChange: (c: Clip[]) => void }> = ({ clips, items, onChange }) => {
  const [active, setActive] = useState(0);
  useEffect(() => { setActive((i) => Math.min(i, Math.max(0, clips.length - 1))); }, [clips.length]);
  if (!clips.length) return <p className="muted">1단계에서 영상을 고르면 여기에 클립이 생겨요. 여러 개를 이어붙일 수 있어요.</p>;
  const duplicate = () => {
    const length = clip.end - clip.start;
    const duration = item?.duration ?? clip.end;
    const nextStart = clip.end + 0.1 <= duration ? clip.end : Math.max(0, clip.start - length);
    const nextClip = { ...clip, start: nextStart, end: Math.min(duration, nextStart + length) };
    const next = [...clips, nextClip];
    onChange(next);
    setActive(clips.length);
  };
  const clip = clips[active] ?? clips[0];
  const item = items.find((x) => x.id === clip.libraryId);
  return (
    <div className="clip-editor-layout">
      <div className="clip-editor-main">
        <ClipCard
          key={`${clip.libraryId}-${active}`}
          index={active}
          clip={clip}
          item={item}
          onChange={(nc) => onChange(clips.map((x, j) => (j === active ? nc : x)))}
        />
      </div>
      <aside className="clip-sequence" aria-label="클립 목록">
        <div className="clip-sequence-head">
          <div className="clip-sequence-title"><strong>클립 목록</strong><span>{clips.length}개</span></div>
        </div>
        <div className="clip-sequence-list">
          {clips.map((c, i) => {
            const it = items.find((x) => x.id === c.libraryId);
            return (
              <div key={`${c.libraryId}-${i}`} className={`clip-sequence-item ${active === i ? 'active' : ''}`}>
                <button type="button" className="clip-sequence-select" onClick={() => setActive(i)} aria-pressed={active === i}>
                  <span className="clip-sequence-thumb" style={it?.status === 'ready' ? { backgroundImage: `url(${filmstripUrl(it.id)})` } : undefined}>{i + 1}</span>
                  <span className="clip-sequence-info"><strong>{it?.title ?? '(삭제된 항목)'}</strong><small>{mmss(c.start)}–{mmss(c.end)} · {mmss(c.end - c.start)}</small></span>
                </button>
                <button
                  type="button"
                  className="clip-sequence-remove"
                  onClick={() => {
                    const next = clips.filter((_, j) => j !== i);
                    onChange(next);
                    setActive((current) => current === i ? Math.min(i, next.length - 1) : current > i ? current - 1 : current);
                  }}
                  aria-label={`${i + 1}번 클립 삭제`}
                  title="클립 삭제"
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
        <p className="clip-sequence-hint">목록에서 클립을 선택해 구간을 조정하세요.</p>
        <button type="button" className="primary clip-add-button" onClick={duplicate}>＋ 클립 추가</button>
      </aside>
    </div>
  );
};
