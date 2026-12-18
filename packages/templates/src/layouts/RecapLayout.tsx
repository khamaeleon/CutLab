import React from 'react';
import { AbsoluteFill, Img } from 'remotion';
import { displayTitle, layoutY } from '@cutlab/core';
import { RichText } from '../components/RichLine';
import { Subtitle } from '../components/Subtitle';
import { resolveSrc, VideoBox } from '../components/VideoBox';
import type { ShortProps } from '../types';

/** 스토리 몰아보기: 검은 배경, 상단 2줄 제목(빨강 강조), 큰 영상, 노란 자막, 하단 작품명. */
export const RecapLayout: React.FC<ShortProps> = ({ timeline: t, videoSrc, audioSrcs, subtitles, workLogoSrc }) => {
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
        {y.bottomY !== null && t.workLogo && workLogoSrc ? (
          <WorkLogo src={workLogoSrc} aspect={t.workLogo.aspect} top={y.bottomY} height={Math.round(y.bottomSize * 1.3)} />
        ) : y.bottomY !== null && t.workTitle.trim() && (
          <div style={{ position: 'absolute', top: y.bottomY, left: 40, right: 40 }}>
            <RichText text={t.workTitle} accent={y.accentColor} accentFont={y.accentFont} accentScale={y.accentScale} color={y.bottomColor} base={y.bottomSize} min={Math.round(y.bottomSize * 0.65)} maxLines={1} font={y.bottomFont} stroke={Math.max(3, Math.round(y.bottomSize * 0.11))} />
          </div>
        )}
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

/** 최하단 작품 로고(투명 PNG). 글자 크기(bottomSize)에 맞춘 높이로, 너무 넓으면 760px 폭에 맞춰 줄인다. */
const WorkLogo: React.FC<{ src: string; aspect: number; top: number; height: number }> = ({ src, aspect, top, height }) => {
  const h = Math.min(height, Math.round(760 / aspect));
  return <Img src={resolveSrc(src)} style={{ position: 'absolute', top: top + Math.round((height - h) / 2), left: Math.round((1080 - h * aspect) / 2), width: Math.round(h * aspect), height: h }} />;
};
