import React from 'react';
import { AbsoluteFill, Audio, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { AUDIO_LEVELS, dbToGain, segmentDuration, type SfxName, type Timeline, type Transition } from '@cutlab/core';
import { FPS } from '../types';
import { resolveSrc } from './VideoBox';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
/** 전환이 컷 앞뒤로 걸치는 시간(초) */
export const TRANSITION_BEFORE = 0.15;
export const TRANSITION_AFTER = 0.25;
const SOUND: Record<Transition, SfxName> = { leak: 'swish', flash: 'whoosh', zoom: 'whoosh' };

/** 전환이 있는 컷: 들어오는 구간의 시작 시각(초)과 종류 */
export function transitionCuts(t: Timeline): Array<{ at: number; kind: Transition }> {
  const out: Array<{ at: number; kind: Transition }> = [];
  let at = 0;
  for (const s of t.segments) {
    if (s.effect?.transition && at > 0) out.push({ at, kind: s.effect.transition });
    at += segmentDuration(s);
  }
  return out;
}

/** 전환 효과음(컷 0.1초 전) */
export const transitionSfx = (t: Timeline): Array<{ name: SfxName; at: number }> =>
  transitionCuts(t).map((c) => ({ name: SOUND[c.kind], at: Math.max(0, c.at - 0.1) }));

/** 영상 칸 위에 얹는 전환 층(빛 번짐·플래시). 줌 블러는 VideoBox가 영상 자체를 움직인다 */
export const TransitionOverlays: React.FC<{ t: Timeline }> = ({ t }) => (
  <>
    {transitionCuts(t).filter((c) => c.kind !== 'zoom').map((c, i) => (
      <Sequence key={i} from={Math.round((c.at - TRANSITION_BEFORE) * FPS)} durationInFrames={Math.round((TRANSITION_BEFORE + TRANSITION_AFTER) * FPS)} layout="none">
        {c.kind === 'flash' ? <Flash /> : <Leak />}
      </Sequence>
    ))}
  </>
);

const Flash: React.FC = () => {
  const s = useCurrentFrame() / FPS;
  return <AbsoluteFill style={{ background: '#ffffff', opacity: interpolate(s, [0, TRANSITION_BEFORE, TRANSITION_BEFORE + TRANSITION_AFTER], [0, 0.95, 0], clamp) }} />;
};

/** 금빛 빛 번짐: 따뜻한 빛줄기가 비스듬히 스친다(screen 합성) */
const Leak: React.FC = () => {
  const s = useCurrentFrame() / FPS;
  const total = TRANSITION_BEFORE + TRANSITION_AFTER;
  const x = interpolate(s, [0, total], [-120, 120], clamp);
  const o = interpolate(s, [0, TRANSITION_BEFORE, total], [0, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ overflow: 'hidden', mixBlendMode: 'screen', opacity: o }}>
      <div style={{ position: 'absolute', top: '-30%', bottom: '-30%', left: '15%', width: '75%', transform: `translateX(${x}%) skewX(-18deg)`, filter: 'blur(24px)', background: 'linear-gradient(90deg, transparent, #ffb34788 22%, #fff1c8 50%, #ff8a3d88 78%, transparent)' }} />
      <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 50%, #ffd99a55, transparent 70%)' }} />
    </AbsoluteFill>
  );
};

/** 전환 효과음 */
export const TransitionSounds: React.FC<{ t: Timeline; srcs?: Partial<Record<SfxName, string>> }> = ({ t, srcs }) => (
  <>
    {transitionSfx(t).map((c, i) => srcs?.[c.name] ? (
      <Sequence key={i} from={Math.round(c.at * FPS)} durationInFrames={FPS * 2} layout="none">
        <Audio src={resolveSrc(srcs[c.name]!)} volume={dbToGain(AUDIO_LEVELS.sfxDb)} />
      </Sequence>
    ) : null)}
  </>
);
