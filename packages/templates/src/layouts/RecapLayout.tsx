import React from 'react';
import { AbsoluteFill } from 'remotion';
import { layoutY } from '@cutlab/core';
import { RichText } from '../components/RichLine';
import { Subtitle } from '../components/Subtitle';
import { VideoBox } from '../components/VideoBox';
import type { ShortProps } from '../types';

/** 스토리 몰아보기: 검은 배경, 상단 2줄 제목(빨강 강조), 큰 영상, 노란 자막, 하단 작품명. */
export const RecapLayout: React.FC<ShortProps> = ({ timeline: t, videoSrc, audioSrcs, subtitles }) => {
  const y = layoutY('story-recap', t.layout);
  return (
    <AbsoluteFill style={{ background: y.background ?? '#000' }}>
      <div style={{ position: 'absolute', top: y.titleY, left: 40, right: 40 }}>
        {t.title.map((line, i) => (
          <RichText key={i} text={line} accent={y.accentColor} color={y.titleColor} base={92} min={60} maxLines={1} font="Black Han Sans" stroke={12} />
        ))}
      </div>
      <VideoBox t={t} x={0} y={y.videoY} W={1080} H={y.videoH} videoSrc={videoSrc} audioSrcs={audioSrcs} />
      <Subtitle cues={subtitles} y={y.subtitleY} base={64} color={y.subtitleColor} />
      <div style={{ position: 'absolute', top: y.bottomY ?? 1680, left: 40, right: 40 }}>
        <RichText text={t.workTitle} accent={y.accentColor} color={y.bottomColor} base={72} min={48} maxLines={1} font="Black Han Sans" stroke={8} />
      </div>
    </AbsoluteFill>
  );
};
