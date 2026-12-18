import React from 'react';
import { useCurrentFrame } from 'remotion';
import type { Cue } from '../fit';
import { FPS, SUB_YELLOW } from '../types';
import { RichText } from './RichLine';

const referenceAccent = (text: string) => {
  if (/위험|배신|죽|싸움|갈등|분노|화가/.test(text)) return '#ff4d6d';
  if (/\d|돈|비용|점수|만원|핵심/.test(text)) return '#ffd600';
  if (/사랑|여성|남성|여자|남자/.test(text)) return '#5ce1e6';
  return '#ffad66';
};

/** 내레이션 자막은 color·narrationFont·narrationY, 원본 대사 자막은 dialogueColor·font·y로 그린다(없으면 같은 모양·자리).
 * narrationY가 대사 자리와 다르면(바로 만들기) 대사와 내레이션이 같은 때 나와도 둘 다 보여 준다. */
export const Subtitle: React.FC<{ cues: Cue[]; y: number; narrationY?: number; base: number; color?: string; font?: string; dialogueColor?: string; narrationFont?: string; narrationBase?: number; colorful?: boolean; accentColor?: string }> = ({ cues, y, narrationY, base, color = SUB_YELLOW, font = 'Pretendard', dialogueColor, narrationFont, narrationBase, colorful = false, accentColor }) => {
  const t = useCurrentFrame() / FPS;
  const active = (c: Cue) => t >= c.start && t < c.end && !!c.text.trim();
  const pick = (list: Cue[]) => list.filter((c) => c.id?.startsWith('custom-') && active(c)).at(-1) ?? list.find(active);
  const separate = narrationY !== undefined && narrationY !== y;
  const shown = separate
    ? [pick(cues.filter((c) => c.kind !== 'narration')), pick(cues.filter((c) => c.kind === 'narration'))].filter((c): c is Cue => !!c)
    : [pick(cues)].filter((c): c is Cue => !!c);
  if (!shown.length) return null;
  return (
    <>
      {shown.map((cue, i) => {
        const isDialogue = cue.kind === 'dialogue';
        return (
          <div key={i} style={{ position: 'absolute', left: 50, right: 50, top: cue.kind === 'narration' ? narrationY ?? y : y }}>
            <RichText
              text={cue.text}
              accent={colorful ? referenceAccent(cue.text) : "#FF4D6D"}
              color={isDialogue ? dialogueColor ?? color : color}
              base={cue.kind === 'narration' ? narrationBase ?? base : base}
              min={Math.min(44, base)}
              maxLines={2}
              font={cue.kind === 'narration' ? narrationFont ?? font : font}
              stroke={9}
              maxWidth={960}
            />
          </div>
        );
      })}
    </>
  );
};
