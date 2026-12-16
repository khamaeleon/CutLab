import React, { useEffect, useState } from 'react';
import { continueRender, delayRender } from 'remotion';
import { layoutY } from '@cutlab/core';
import { loadFonts } from './fonts';
import { MessageLayout } from './layouts/MessageLayout';
import { RecapLayout } from './layouts/RecapLayout';
import { CommentCard } from './components/CommentCard';
import { Sfx } from './components/Sfx';
import { Music } from './components/Music';
import type { ShortProps } from './types';

export const Short: React.FC<ShortProps> = (props) => {
  const [handle] = useState(() => delayRender('fonts'));
  useEffect(() => {
    const t = props.timeline;
    const y = layoutY(t.format, t.layout, t.editingPreset);
    loadFonts(['Black Han Sans', 'Pretendard', y.titleFont, y.accentFont, y.subtitleFont, y.narrationFont, y.bottomFont]).finally(() => continueRender(handle));
  }, [handle]);
  return (
    <>
      {props.timeline.format === 'story-recap' ? <RecapLayout {...props} /> : <MessageLayout {...props} />}
      <CommentCard card={props.timeline.commentCard} channel={props.channel} y={props.timeline.format === 'story-recap' ? 400 : 560} />
      <Sfx t={props.timeline} srcs={props.sfxSrcs} />
      <Music t={props.timeline} src={props.musicSrc} />
    </>
  );
};
