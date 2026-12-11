import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Img, continueRender, delayRender } from 'remotion';
import '@fontsource/black-han-sans';
import 'pretendard/dist/web/static/pretendard.css';
import { FORMATS } from '@cutlab/core';
import { RichText } from './components/RichLine';
import { resolveSrc } from './components/VideoBox';
import type { ThumbProps } from './types';

/** 세로 썸네일: 장면 사진 + 아래쪽 어둡게 + 큰 2줄 문구 + 채널 이름. */
export const Thumbnail: React.FC<ThumbProps> = ({ image, text, format, channelName }) => {
  const [handle] = useState(() => delayRender('thumb-fonts'));
  useEffect(() => {
    document.fonts.load('400 120px "Black Han Sans"', '가나다').catch(() => undefined).finally(() => continueRender(handle));
  }, [handle]);
  const accent = FORMATS[format].accent;
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <Img src={resolveSrc(image)} style={{ width: 1080, height: 1920, objectFit: 'cover' }} />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0) 35%, rgba(0,0,0,0.55) 58%, rgba(0,0,0,0.92) 100%)' }} />
      <div style={{ position: 'absolute', left: 40, right: 40, bottom: 260 }}>
        {text.map((line, i) => (
          <RichText key={i} text={line} accent={accent} base={132} min={80} maxLines={1} font="Black Han Sans" stroke={14} />
        ))}
      </div>
      {channelName ? (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 150, textAlign: 'center', fontFamily: 'Pretendard', fontWeight: 800, fontSize: 44, color: 'rgba(255,255,255,0.85)' }}>
          {channelName}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
