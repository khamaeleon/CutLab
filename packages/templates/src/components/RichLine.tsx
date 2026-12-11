import React from 'react';
import { parseRich } from '@cutlab/core';
import { fitLines } from '../fit';

type Props = {
  text: string;
  accent: string;
  color?: string;
  base: number;
  min: number;
  maxLines: number;
  font: string;
  stroke: number;
  maxWidth?: number;
};

/** "[강조]" 표기를 지원하는 외곽선 텍스트 블록(가운데 정렬). */
export const RichText: React.FC<Props> = ({ text, accent, color = '#fff', base, min, maxLines, font, stroke, maxWidth = 980 }) => {
  const plain = text.replace(/\[([^\[\]]+)\]/g, '$1');
  const fit = fitLines(plain, { maxWidth, base, min, maxLines });
  // 줄바꿈 위치를 원문(강조 포함)에 다시 적용하기 위해 글자 단위로 강조 여부를 계산한다.
  const flags: boolean[] = [];
  for (const p of parseRich(text)) for (const _ of p.text) flags.push(p.hl);
  let idx = 0;
  return (
    <div style={{ textAlign: 'center', fontFamily: `"${font}", "Noto Sans JP", "Noto Sans SC", "Hiragino Sans", "PingFang SC", sans-serif`, fontWeight: font === 'Pretendard' ? 800 : 400, fontSize: fit.fontSize, lineHeight: 1.22 }}>
      {fit.lines.map((line, li) => {
        // fitLines가 단어 사이 공백 하나만 남기므로 원문에서 공백 개수 차이를 건너뛴다.
        while (idx < plain.length && plain[idx] === ' ' && line[0] !== ' ') idx++;
        const chars = [...line].map((ch) => {
          const hl = flags[idx] ?? false;
          idx++;
          return { ch, hl };
        });
        return (
          <div key={li} style={{ whiteSpace: 'pre' }}>
            {chars.map((c, i) => (
              <span
                key={i}
                style={{ color: c.hl ? accent : color, WebkitTextStroke: `${stroke}px #000`, paintOrder: 'stroke fill' }}
              >
                {c.ch}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
};
