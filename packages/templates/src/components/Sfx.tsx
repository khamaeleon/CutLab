import React from 'react';
import { Audio, Sequence } from 'remotion';
import { AUDIO_LEVELS, dbToGain, type SfxName, type Timeline } from '@cutlab/core';
import { sfxCues } from '../fx';
import { FPS } from '../types';
import { resolveSrc } from './VideoBox';

export const Sfx: React.FC<{ t: Timeline; srcs?: Partial<Record<SfxName, string>> }> = ({ t, srcs }) => (
  <>
    {sfxCues(t).map((c, i) =>
      srcs?.[c.name] ? (
        <Sequence key={i} from={Math.round(c.at * FPS)} durationInFrames={FPS * 2} layout="none">
          <Audio src={resolveSrc(srcs[c.name]!)} volume={dbToGain(AUDIO_LEVELS.sfxDb)} />
        </Sequence>
      ) : null,
    )}
  </>
);
