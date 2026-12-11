import React from 'react';
import { useCurrentFrame } from 'remotion';
import type { Cue } from '../fit';
import { FPS, SUB_YELLOW } from '../types';
import { RichText } from './RichLine';

export const Subtitle: React.FC<{ cues: Cue[]; y: number; base: number; color?: string }> = ({ cues, y, base, color = SUB_YELLOW }) => {
  const t = useCurrentFrame() / FPS;
  const cue = cues.find((c) => t >= c.start && t < c.end);
  if (!cue) return null;
  return (
    <div style={{ position: 'absolute', left: 50, right: 50, top: y }}>
      <RichText
        text={cue.text}
        accent="#FF4D6D"
        color={color}
        base={base}
        min={44}
        maxLines={2}
        font="Pretendard"
        stroke={9}
        maxWidth={960}
      />
    </div>
  );
};
