import React from 'react';
import { AbsoluteFill, Img } from 'remotion';
import { layoutY } from '@cutlab/core';
import { RichText } from '../components/RichLine';
import { Subtitle } from '../components/Subtitle';
import { VideoBox, resolveSrc } from '../components/VideoBox';
import type { ShortProps } from '../types';

/** 기본 극장풍 프레임(이미지가 없을 때): 어두운 바탕 + 상단 붉은 조명 + 하단 객석 실루엣. */
const DefaultFrame: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        'radial-gradient(ellipse 120% 40% at 50% 0%, rgba(150,20,30,0.85) 0%, rgba(60,8,12,0.9) 45%, #0b0507 75%), #0b0507',
    }}
  >
    <div
      style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, height: 300,
        background:
          'repeating-radial-gradient(circle at 50% 140%, #150a0c 0 34px, #1f0f12 34px 40px)',
        opacity: 0.9,
      }}
    />
  </AbsoluteFill>
);

/** 명작 메시지: 극장풍 배경, 상단 2줄 제목(노랑 강조), 정사각 영상, 워터마크, 노란 자막. */
export const MessageLayout: React.FC<ShortProps> = ({ timeline: t, videoSrc, audioSrcs, subtitles, frameImage }) => {
  const y = layoutY('movie-message', t.layout);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {/* 사용자가 배경색을 고르면 그 색, 아니면 프레임 이미지 또는 기본 극장풍 */}
      {t.layout?.background ? (
        <AbsoluteFill style={{ background: t.layout.background }} />
      ) : frameImage ? (
        <Img src={resolveSrc(frameImage)} style={{ width: 1080, height: 1920 }} />
      ) : (
        <DefaultFrame />
      )}
      <div style={{ position: 'absolute', top: y.titleY, left: 40, right: 40 }}>
        {t.title.map((line, i) => (
          <div key={i} style={i === 1 && y.accentDy ? { position: 'relative', top: y.accentDy } : undefined}>
          <RichText
            text={i === 1 && !line.includes('[') ? `[${line}]` : line}
            accent={y.accentColor}
            accentFont={y.accentFont}
            accentScale={y.accentScale}
            color={y.titleColor}
            base={y.titleSize}
            min={Math.round(y.titleSize * 0.65)}
            maxLines={1}
            font={y.titleFont}
            stroke={Math.max(4, Math.round(y.titleSize * 0.12))}
          />
          </div>
        ))}
      </div>
      <VideoBox t={t} x={0} y={y.videoY} W={1080} H={y.videoH} videoSrc={videoSrc} audioSrcs={audioSrcs}>
        <div
          style={{
            position: 'absolute', top: 24, right: 28, fontFamily: 'Black Han Sans', fontSize: 40,
            color: 'rgba(255,255,255,0.75)', WebkitTextStroke: '2px rgba(0,0,0,0.5)', paintOrder: 'stroke fill',
          }}
        >
          CutLab
        </div>
      </VideoBox>
      <Subtitle cues={subtitles} y={y.subtitleY} narrationY={y.narrationY} base={y.subtitleSize} narrationBase={y.narrationSize} color={y.subtitleColor} font={y.subtitleFont} dialogueColor={y.dialogueColor} narrationFont={y.narrationFont} />
    </AbsoluteFill>
  );
};
