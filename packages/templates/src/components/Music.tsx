import React from 'react';
import { Audio, interpolate, useVideoConfig } from 'remotion';
import type { Timeline } from '@cutlab/core';
import { FPS } from '../types';
import { resolveSrc } from './VideoBox';

/** 영상 전체에 까는 배경음악. 시작·끝을 페이드로 부드럽게 한다. endAt(초)이 있으면 그때 끝나게(채널 엔딩 음악으로 넘어갈 때) */
export const Music: React.FC<{ t: Timeline; src?: string; endAt?: number; startAt?: number }> = ({ t, src, endAt, startAt = 0 }) => {
  const { durationInFrames: total } = useVideoConfig();
  const durationInFrames = endAt ? Math.min(total, Math.round(endAt * FPS)) : total;
  const m = t.music;
  if (!m || !src) return null;
  const inF = Math.max(1, Math.round(m.fadeIn * FPS));
  const outF = Math.max(1, Math.round(m.fadeOut * FPS));
  const volume = (f: number) =>
    m.volume *
    Math.min(
      // startAt이 있으면(채널 오프닝 음악 뒤) 그때부터 1.6초에 걸쳐 들어온다
      startAt > 0
        ? interpolate(f, [startAt * FPS, (startAt + 1.6) * FPS], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        : interpolate(f, [0, inF], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
      interpolate(f, [durationInFrames - outF, durationInFrames], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
    );
  return <Audio src={resolveSrc(src)} volume={volume} />;
};
