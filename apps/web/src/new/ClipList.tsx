import React, { useRef, useState } from 'react';
import { TrimBar } from './TrimBar';
import { dragRange } from './trim';
import { libraryFileUrl, mmss, type Clip, type LibraryItem } from '../api';

const r1 = (n: number) => Math.round(n * 10) / 10;

const ClipCard: React.FC<{
  index: number;
  clip: Clip;
  item?: LibraryItem;
  count: number;
  onChange: (c: Clip) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}> = ({ index, clip, item, count, onChange, onMove, onRemove }) => {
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
        <div className="row-actions">
          <button type="button" className="ghost" onClick={() => onMove(-1)} disabled={index === 0} aria-label="위로">↑</button>
          <button type="button" className="ghost" onClick={() => onMove(1)} disabled={index === count - 1} aria-label="아래로">↓</button>
          <button type="button" className="ghost" onClick={onRemove} aria-label="클립 빼기">✕</button>
        </div>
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
        <>
          <TrimBar item={item} range={clip} playhead={playhead} onChange={(r) => onChange({ ...clip, ...r })} onSeek={seek} />
          <div className="range">
            <button type="button" className="ghost" onClick={() => onChange({ ...clip, ...dragRange(clip, 'start', r1(video.current?.currentTime ?? playhead), item.duration) })}>
              재생 위치를 시작으로
            </button>
            <button type="button" className="ghost" onClick={() => onChange({ ...clip, ...dragRange(clip, 'end', r1(video.current?.currentTime ?? playhead), item.duration) })}>
              재생 위치를 끝으로
            </button>
            <span className="muted small">손잡이를 끌거나, 손잡이를 고른 뒤 ←→(0.1초)·Shift+←→(1초)로 조절해요</span>
          </div>
        </>
      ) : null}
    </div>
  );
};

export const ClipList: React.FC<{ clips: Clip[]; items: LibraryItem[]; onChange: (c: Clip[]) => void }> = ({ clips, items, onChange }) => {
  if (!clips.length) return <p className="muted">1단계에서 영상을 고르면 여기에 클립이 생겨요. 여러 개를 이어붙일 수 있어요.</p>;
  const move = (i: number, d: -1 | 1) => {
    const next = [...clips];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div className="clips">
      {clips.map((c, i) => (
        <ClipCard
          key={`${c.libraryId}-${i}`}
          index={i}
          clip={c}
          count={clips.length}
          item={items.find((x) => x.id === c.libraryId)}
          onChange={(nc) => onChange(clips.map((x, j) => (j === i ? nc : x)))}
          onMove={(d) => move(i, d)}
          onRemove={() => onChange(clips.filter((_, j) => j !== i))}
        />
      ))}
    </div>
  );
};
