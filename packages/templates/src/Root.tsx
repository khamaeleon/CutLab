import React from 'react';
import { Composition, registerRoot } from 'remotion';
import { totalDuration } from '@cutlab/core';
import { Short } from './Short';
import { Thumbnail } from './Thumbnail';
import { ChannelBadgeStill } from './components/BadgeStill';
import { FPS, HEIGHT, WIDTH, type ShortProps, type ThumbProps } from './types';

/** 코너 배지 등장(0.3초)이 끝난 뒤 한 장 */
export const BADGE_FRAMES = 30;

export const durationInFrames = (p: ShortProps) => Math.max(1, Math.ceil(totalDuration(p.timeline) * FPS));

const defaultProps: ShortProps = {
  timeline: {
    version: 2,
    format: 'story-recap',
    title: ['제목 첫 줄', '제목 [둘째] 줄'],
    workTitle: '작품명',
    source: { width: 1920, height: 1080, duration: 10, crop: [0, 0, 1920, 1080] },
    segments: [{ id: 's1', type: 'narrate', src: [0, 5], narration: '미리보기용 내레이션' }],
    confirmed: false,
    overrides: [],
  },
  videoSrc: 'proxy.mp4',
  audioSrcs: {},
  subtitles: [{ start: 0, end: 5, text: '미리보기용 내레이션' }],
};

const thumbDefaults: ThumbProps = { image: 'thumb-frame.jpg', text: ['썸네일 첫 줄', '[강조] 둘째 줄'], format: 'story-recap' };

const RemotionRoot: React.FC = () => (
  <>
  <Composition
    id="Thumbnail"
    component={Thumbnail as unknown as React.FC<Record<string, unknown>>}
    width={WIDTH}
    height={HEIGHT}
    fps={FPS}
    durationInFrames={1}
    defaultProps={thumbDefaults as unknown as Record<string, unknown>}
  />
  <Composition
    id="ChannelBadge"
    component={ChannelBadgeStill as unknown as React.FC<Record<string, unknown>>}
    width={WIDTH}
    height={HEIGHT}
    fps={FPS}
    durationInFrames={BADGE_FRAMES}
    defaultProps={{ timeline: defaultProps.timeline } as unknown as Record<string, unknown>}
  />
  <Composition
    id="Short"
    component={Short as unknown as React.FC<Record<string, unknown>>}
    width={WIDTH}
    height={HEIGHT}
    fps={FPS}
    durationInFrames={300}
    defaultProps={defaultProps as unknown as Record<string, unknown>}
    calculateMetadata={({ props }) => ({ durationInFrames: durationInFrames(props as unknown as ShortProps) })}
  />
  </>
);

registerRoot(RemotionRoot);
