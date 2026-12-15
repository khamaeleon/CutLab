import React from 'react';
import { segmentDuration, type Segment, type Timeline } from '@cutlab/core';

export type EditorTool = 'summary' | 'video' | 'text' | 'audio' | 'captions' | 'effects' | 'layout' | 'quality';
const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const textOf = (segment: Segment) => segment.type === 'dialogue'
  ? segment.caption || '원본 대사 자막'
  : segment.narration || segment.caption || '내레이션';

export const FinalTimeline: React.FC<{
  timeline: Timeline;
  selectedSegmentId: string | null;
  playhead: number;
  zoom: number;
  onZoom: (zoom: number) => void;
  onSelect: (tool: EditorTool, segmentId: string | null, time: number) => void;
}> = ({ timeline, selectedSegmentId, playhead, zoom, onZoom, onSelect }) => {
  const total = timeline.segments.reduce((sum, segment) => sum + segmentDuration(segment), 0);
  const starts = timeline.segments.reduce<number[]>((acc, segment, index) => [
    ...acc,
    index ? acc[index - 1] + segmentDuration(timeline.segments[index - 1]) : 0,
  ], []);
  const width = Math.max(920, total * 15 * zoom);
  const ticks = Array.from({ length: Math.ceil(total / 5) + 1 }, (_, i) => i * 5).filter((time) => time <= total);
  const left = (time: number) => `${(time / Math.max(total, 0.1)) * 100}%`;
  const span = (duration: number) => `${(duration / Math.max(total, 0.1)) * 100}%`;
  const selectSegment = (tool: EditorTool, index: number) => onSelect(tool, timeline.segments[index].id, starts[index] ?? 0);

  const lane = (label: string, className: string, children: React.ReactNode) => (
    <div className={`final-track ${className}`} key={label}>
      <strong className="final-track-label">{label}</strong>
      <div className="final-track-content" style={{ width }}>
        {children}
      </div>
    </div>
  );

  const waveform = (segment: Segment, index: number) => Array.from({ length: 32 }, (_, bar) => {
    const height = 18 + ((bar * 17 + index * 13) % 60);
    return <i key={bar} style={{ height: `${height}%` }} />;
  });

  return (
    <section className="final-timeline" aria-label="영상 타임라인">
      <div className="final-timeline-toolbar">
        <strong>타임라인</strong>
        <span>{mmss(playhead)} / {mmss(total)}</span>
        <label className="final-zoom">확대
          <input type="range" min="0.55" max="2.4" step="0.05" value={zoom} onChange={(event) => onZoom(Number(event.target.value))} />
        </label>
        <span>{Math.round(zoom * 100)}%</span>
      </div>
      <div className="final-timeline-scroll">
        <div className="final-timeline-canvas" style={{ width: width + 126 }}>
          <div className="final-ruler">
            <strong className="final-track-label">시간</strong>
            <div className="final-ruler-content" style={{ width }}>
              {ticks.map((time) => <span key={time} style={{ left: left(time) }}>{mmss(time)}</span>)}
            </div>
          </div>
          <div className="final-tracks">
            {lane('영상', 'video-track', timeline.segments.map((segment, index) => (
              <button
                key={segment.id}
                type="button"
                className={`final-clip video-clip ${selectedSegmentId === segment.id ? 'selected' : ''} ${segment.type}`}
                style={{ left: left(starts[index] ?? 0), width: span(segmentDuration(segment)) }}
                onClick={() => selectSegment('video', index)}
                title={`${segment.type === 'freeze' ? '정지 화면' : '영상'} · ${segmentDuration(segment).toFixed(1)}초`}
              >
                <span>{segment.type === 'freeze' ? '정지' : `${segment.src[0].toFixed(1)}–${segment.src[1].toFixed(1)}초`}</span>
              </button>
            )))}
            {lane('텍스트', 'text-track', <>
              <button type="button" className="final-clip title-clip" style={{ left: '0%', width: '100%' }} onClick={() => onSelect('text', null, playhead)}>
                <b>T</b><span>{timeline.title.filter(Boolean).join(' · ') || '제목'}</span>
              </button>
              {timeline.segments.map((segment, index) => (
                <button key={segment.id} type="button" className={`final-clip caption-clip ${selectedSegmentId === segment.id ? 'selected' : ''}`} style={{ left: left(starts[index] ?? 0), width: span(segmentDuration(segment)) }} onClick={() => selectSegment('captions', index)} title="자막 선택">
                  <b>T</b><span>{textOf(segment)}</span>
                </button>
              ))}
            </>)}
            {lane('내레이션', 'audio-track', timeline.segments.map((segment, index) => segment.type === 'dialogue' ? null : (
              <button key={segment.id} type="button" className={`final-clip narration-clip ${selectedSegmentId === segment.id ? 'selected' : ''}`} style={{ left: left(starts[index] ?? 0), width: span(segmentDuration(segment)) }} onClick={() => selectSegment('audio', index)} title="AI 내레이션 선택">
                <span className="waveform" aria-hidden="true">{waveform(segment, index)}</span>
                <span className="waveform-label">{segment.audio ? 'AI 음성' : '음성 생성 대기'}</span>
              </button>
            )))}
            {lane('원본 대사', 'dialogue-track', timeline.segments.map((segment, index) => segment.type !== 'dialogue' ? null : (
              <button key={segment.id} type="button" className={`final-clip dialogue-clip ${selectedSegmentId === segment.id ? 'selected' : ''}`} style={{ left: left(starts[index] ?? 0), width: span(segmentDuration(segment)) }} onClick={() => selectSegment('captions', index)} title="원본 대사 선택">
                <span>{segment.caption || '원본 대사'}</span>
              </button>
            )))}
            {lane('효과', 'effect-track', timeline.segments.map((segment, index) => {
              const count = (segment.fx?.length ?? 0) + (segment.sfx?.length ?? 0);
              return count ? (
                <button key={segment.id} type="button" className={`final-clip effect-clip ${selectedSegmentId === segment.id ? 'selected' : ''}`} style={{ left: left(starts[index] ?? 0), width: span(segmentDuration(segment)) }} onClick={() => selectSegment('effects', index)} title={`${count}개 효과`}>
                  <span>✦ {count}개 효과</span>
                </button>
              ) : null;
            }))}
            <div className="final-playhead" style={{ left: `calc(126px + ${left(playhead)})` }} aria-hidden="true"><i /></div>
          </div>
        </div>
      </div>
    </section>
  );
};
