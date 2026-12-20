import React from 'react';
import { Audio, Freeze, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, Easing } from 'remotion';
import { AUDIO_LEVELS, coverRect, dbToGain, segmentDuration, type Rect, type Segment, type Timeline } from '@cutlab/core';
import { fxStyle } from '../fx';
import { TransitionOverlays } from './Transitions';
import { FPS } from '../types';

export const resolveSrc = (s: string) => (/^(https?:|blob:|data:|\/)/.test(s) ? s : staticFile(s));

/** 원본 소리 크기: 대사는 그대로, 내레이션 밑에서는 낮게 깐다. */
const ORIGINAL_VOLUME = { narrate: dbToGain(AUDIO_LEVELS.bedDb), dialogue: dbToGain(AUDIO_LEVELS.speechDb), freeze: 0 } as const;

/** 크롭된 원본(cw×ch)을 box(W×H)에 cover로 넣고, rect가 있으면 그 영역으로 확대한다. */
function coverTransform(cw: number, ch: number, W: number, H: number, rect?: Rect) {
  const [rx, ry, rw, rh] = rect ?? [0, 0, cw, ch];
  const scale = Math.max(W / rw, H / rh);
  const tx = W / 2 - (rx + rw / 2) * scale;
  const ty = H / 2 - (ry + rh / 2) * scale;
  return { scale, tx, ty };
}

const SegmentView: React.FC<{ seg: Segment; t: Timeline; W: number; H: number; videoSrc: string; audioSrc?: string; frames: number; zoomOut?: boolean }> = ({
  seg, t, W, H, videoSrc, audioSrc, frames, zoomOut,
}) => {
  const frame = useCurrentFrame();
  const cw = t.source.crop[2];
  const ch = t.source.crop[3];
  // 구간 포커스 > 전체 포커스 > 가운데
  const [fx, fy] = seg.effect?.focus ?? [t.layout?.focusX ?? 0.5, t.layout?.focusY ?? 0.5];
  // 참고 스타일: 칸 안에 전부 보이게 맞춘 뒤 videoZoom만큼 키운다(넘친 부분은 칸에서 잘림)
  const containScale = Math.min(W / cw, H / ch) * (t.editingPreset ? t.layout?.videoZoom ?? 1 : 1);
  const from = t.editingPreset
    ? { scale: containScale, tx: (W - cw * containScale) / 2, ty: (H - ch * containScale) / 2 }
    : coverRect(cw, ch, W, H, fx, fy);
  const to = seg.effect?.zoomTo ? coverTransform(cw, ch, W, H, seg.effect.zoomTo) : from;
  // 연속 대사 확대(punch): 화면 가운데를 기준으로 바로 키운다(컷이 바뀌는 순간이라 애니메이션 없이).
  const punch = seg.effect?.punch ?? 1;
  const p = interpolate(frame, [0, FPS * 0.5], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin),
  });
  const k = { scale: from.scale + (to.scale - from.scale) * p, tx: from.tx + (to.tx - from.tx) * p, ty: from.ty + (to.ty - from.ty) * p };
  const startSec = seg.type === 'freeze' ? seg.src : seg.src[0];
  const fxs = fxStyle(seg.fx, frame / FPS);
  // 줌 블러 전환: 나가는 구간은 끝 0.15초에 확 당겨지며 흐려지고, 들어오는 구간은 0.25초에 걸쳐 자리를 잡는다
  const zin = seg.effect?.transition === 'zoom' ? interpolate(frame, [0, FPS * 0.25], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
  const zout = zoomOut ? interpolate(frame, [frames - FPS * 0.15, frames], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
  const zoomK = 1 + 0.3 * zout - 0.15 * zin;
  const blur = 8 * Math.max(zin, zout);
  const video = (
    <OffthreadVideo
      src={resolveSrc(videoSrc)}
      startFrom={Math.round(startSec * FPS)}
      playbackRate={seg.type === 'freeze' ? 1 : seg.effect?.speed ?? 1}
      volume={seg.type === 'narrate' && (t.narrationMode === 'caption' || seg.narrationMuted) ? 1 : ORIGINAL_VOLUME[seg.type]}
      muted={seg.type === 'freeze'}
      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
    />
  );
  return (
    <>
      <div
        style={{
          position: 'absolute', left: 0, top: 0, width: cw, height: ch, transformOrigin: '0 0',
          transform: `translate(${W / 2 + fxs.x}px, ${H / 2 + fxs.y}px) scale(${fxs.scale * punch * zoomK}) translate(${k.tx - W / 2}px, ${k.ty - H / 2}px) scale(${k.scale})`,
          ...(blur > 0.05 && { filter: `blur(${blur}px)` }),
        }}
      >
        {seg.type === 'freeze' ? <Freeze frame={0}>{video}</Freeze> : video}
      </div>
      {fxs.flash > 0 ? <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: fxs.flash }} /> : null}
      {audioSrc && t.narrationMode !== 'caption' && !(seg.type !== 'dialogue' && seg.narrationMuted) ? <Audio src={resolveSrc(audioSrc)} /> : null}
    </>
  );
};

export const VideoBox: React.FC<{
  t: Timeline; x: number; y: number; W: number; H: number; videoSrc: string; audioSrcs: Record<string, string>;
  children?: React.ReactNode;
}> = ({ t, x, y, W, H, videoSrc, audioSrcs, children }) => {
  let cursor = 0;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: W, height: H, overflow: 'hidden', background: '#000' }}>
      {t.segments.map((seg, i) => {
        const frames = Math.max(1, Math.round(segmentDuration(seg) * FPS));
        const from = cursor;
        cursor += frames;
        return (
          <Sequence key={seg.id} from={from} durationInFrames={frames} layout="none">
            <SegmentView seg={seg} t={t} W={W} H={H} videoSrc={videoSrc} audioSrc={audioSrcs[seg.id]} frames={frames} zoomOut={t.segments[i + 1]?.effect?.transition === 'zoom'} />
          </Sequence>
        );
      })}
      <TransitionOverlays t={t} />
      {children}
    </div>
  );
};
