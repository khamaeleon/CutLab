import React from 'react';
import { AbsoluteFill } from 'remotion';
import { displayTitle, layoutY } from '@cutlab/core';
import { RichText } from '../components/RichLine';
import { Subtitle } from '../components/Subtitle';
import { VideoBox } from '../components/VideoBox';
import type { ShortProps } from '../types';

/** 스토리 몰아보기: 검은 배경, 상단 2줄 제목(빨강 강조), 큰 영상, 노란 자막, 하단 작품명. */
export const RecapLayout: React.FC<ShortProps> = ({ timeline: t, videoSrc, audioSrcs, subtitles }) => {
  const y = layoutY('story-recap', t.layout, t.editingPreset);
  if (t.editingPreset === 'reference-story') {
    return (
      <AbsoluteFill style={{ background: y.background ?? '#000' }}>
        {t.layout?.showTitle !== false && (
          <div style={{ position: 'absolute', top: y.titleY, left: 40, right: 40 }}>
            {displayTitle(t).map((line, i) => (
              <div key={i} style={i === 1 && y.accentDy ? { position: 'relative', top: y.accentDy } : undefined}>
                <RichText text={line} accent={y.accentColor} accentFont={y.accentFont} accentScale={y.accentScale} color={y.titleColor} base={y.titleSize} min={Math.round(y.titleSize * 0.65)} maxLines={1} font={y.titleFont} stroke={Math.max(4, Math.round(y.titleSize * 0.13))} />
              </div>
            ))}
          </div>
        )}
        <VideoBox t={t} x={0} y={y.videoY} W={1080} H={y.videoH} videoSrc={videoSrc} audioSrcs={audioSrcs} />
        {t.layout?.showSubtitles !== false && <Subtitle cues={subtitles} y={y.subtitleY} narrationY={y.narrationY} base={y.subtitleSize} narrationBase={y.narrationSize} color={y.subtitleColor} font={y.subtitleFont} dialogueColor={y.dialogueColor} narrationFont={y.narrationFont} colorful accentColor={t.layout?.accentColor} />}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: y.background ?? '#000' }}>
      <div style={{ position: 'absolute', top: y.titleY, left: 40, right: 40 }}>
        {t.title.map((line, i) => (
          <div key={i} style={i === 1 && y.accentDy ? { position: 'relative', top: y.accentDy } : undefined}>
            <RichText text={line} accent={y.accentColor} accentFont={y.accentFont} accentScale={y.accentScale} color={y.titleColor} base={y.titleSize} min={Math.round(y.titleSize * 0.65)} maxLines={1} font={y.titleFont} stroke={Math.max(4, Math.round(y.titleSize * 0.13))} />
          </div>
        ))}
      </div>
      <VideoBox t={t} x={0} y={y.videoY} W={1080} H={y.videoH} videoSrc={videoSrc} audioSrcs={audioSrcs} />
      <Subtitle cues={subtitles} y={y.subtitleY} narrationY={y.narrationY} base={y.subtitleSize} narrationBase={y.narrationSize} color={y.subtitleColor} font={y.subtitleFont} dialogueColor={y.dialogueColor} narrationFont={y.narrationFont} />
      <div style={{ position: 'absolute', top: y.bottomY ?? 1680, left: 40, right: 40 }}>
        <RichText text={t.workTitle} accent={y.accentColor} accentFont={y.accentFont} accentScale={y.accentScale} color={y.bottomColor} base={y.bottomSize} min={Math.round(y.bottomSize * 0.65)} maxLines={1} font={y.bottomFont} stroke={Math.max(3, Math.round(y.bottomSize * 0.11))} />
      </div>
    </AbsoluteFill>
  );
};
