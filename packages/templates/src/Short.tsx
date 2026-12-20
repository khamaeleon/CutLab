import React, { useEffect, useState } from 'react';
import { continueRender, delayRender } from 'remotion';
import { OUTRO_LEAD_SEC, contentDuration, layoutY } from '@cutlab/core';
import { loadFonts } from './fonts';
import { MessageLayout } from './layouts/MessageLayout';
import { RecapLayout } from './layouts/RecapLayout';
import { CommentCard } from './components/CommentCard';
import { Stickers } from './components/Stickers';
import { RankBoard } from './components/RankBoard';
import { PosterIntro } from './components/PosterIntro';
import { Sfx } from './components/Sfx';
import { Music } from './components/Music';
import { Branding, introAt } from './components/Branding';
import { TransitionSounds } from './components/Transitions';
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
      <PosterIntro t={props.timeline} src={props.workPosterSrc} />
      <RankBoard t={props.timeline} />
      <Stickers stickers={props.timeline.stickers} />
      <Branding t={props.timeline} logoSrc={props.channelLogoSrc} sfxSrcs={props.sfxSrcs} voiceSrc={props.endCardVoiceSrc} outroSrc={props.outroSrc} introMusicSrc={props.introMusicSrc} />
      <CommentCard card={props.timeline.commentCard} channel={props.channel} y={props.timeline.format === 'story-recap' ? 400 : 560} />
      <Sfx t={props.timeline} srcs={props.sfxSrcs} />
      <TransitionSounds t={props.timeline} srcs={props.sfxSrcs} />
      <Music t={props.timeline} src={props.musicSrc} startAt={props.introMusicSrc && props.timeline.branding?.intro ? introAt(props.timeline) + 0.6 : undefined} endAt={props.outroSrc && props.timeline.branding?.endCard ? Math.max(1, contentDuration(props.timeline) - OUTRO_LEAD_SEC + 1.5) : undefined} />
    </>
  );
};
