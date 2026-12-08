import React, { useRef } from 'react';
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
  const now = () => r1(video.current?.currentTime ?? 0);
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
          src={`${libraryFileUrl(item.id, 'preview.mp4')}#t=${clip.start}`}
          controls
          preload="metadata"
          className="clip-video"
        />
      ) : (
        <p className="muted small">미리보기를 준비하고 있어요. 구간은 숫자로 먼저 정할 수 있어요.</p>
      )}
      <div className="range">
        <label>
          시작(초)
          <input aria-label="시작(초)" type="number" min={0} step={0.1} value={clip.start} onChange={(e) => onChange({ ...clip, start: Number(e.target.value) })} />
        </label>
        <button type="button" className="ghost" onClick={() => onChange({ ...clip, start: now() })}>지금 위치를 시작으로</button>
        <label>
          끝(초)
          <input aria-label="끝(초)" type="number" min={0} step={0.1} value={clip.end} onChange={(e) => onChange({ ...clip, end: Number(e.target.value) })} />
        </label>
        <button type="button" className="ghost" onClick={() => onChange({ ...clip, end: now() })}>지금 위치를 끝으로</button>
        <span className="muted small">{mmss(Math.max(0, clip.end - clip.start))} 사용</span>
      </div>
    </div>
  );
};

export const ClipList: React.FC<{ clips: Clip[]; items: LibraryItem[]; onChange: (c: Clip[]) => void }> = ({ clips, items, onChange }) => {
  if (!clips.length) return <p className="muted">위에서 「+ 사용」을 눌러 클립을 추가하세요. 여러 개를 이어붙일 수 있어요.</p>;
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
