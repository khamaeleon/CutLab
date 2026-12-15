import React from 'react';
import { fontWeight, parseRich } from '@cutlab/core';
import { fitLines, textWidth } from '../fit';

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
  /** [강조] 글자 글꼴(없으면 font)과 크기 배율(없으면 1) */
  accentFont?: string;
  accentScale?: number;
};

/** "[강조]" 표기를 지원하는 외곽선 텍스트 블록(가운데 정렬). */
export const RichText: React.FC<Props> = ({ text, accent, color = '#fff', base, min, maxLines, font, stroke, maxWidth = 980, accentFont, accentScale = 1 }) => {
  const plain = text.replace(/\[([^\[\]]+)\]/g, '$1');
  // 강조 글자를 키우면 그만큼 줄이 길어지므로, 강조 글자 비율만큼 폭을 줄여 맞춘다.
  const hlText = parseRich(text).filter((p) => p.hl).map((p) => p.text).join('');
  const share = plain.length ? textWidth(hlText, 1) / Math.max(1e-6, textWidth(plain, 1)) : 0;
  const fit = fitLines(plain, { maxWidth: maxWidth / (1 + Math.max(0, accentScale - 1) * share), base, min, maxLines });
  const family = (f: string) => `"${f}", "Noto Sans JP", "Noto Sans SC", "Hiragino Sans", "PingFang SC", sans-serif`;
  // 줄바꿈 위치를 원문(강조 포함)에 다시 적용하기 위해 글자 단위로 강조 여부를 계산한다.
  const flags: boolean[] = [];
  for (const p of parseRich(text)) for (const _ of p.text) flags.push(p.hl);
  let idx = 0;
  return (
    <div style={{ textAlign: 'center', fontFamily: family(font), fontWeight: fontWeight(font), fontSize: fit.fontSize, lineHeight: 1.22 }}>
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
                style={{
                  color: c.hl ? accent : color, WebkitTextStroke: `${stroke}px #000`, paintOrder: 'stroke fill',
                  ...(c.hl && accentFont && accentFont !== font && { fontFamily: family(accentFont), fontWeight: fontWeight(accentFont) }),
                  ...(c.hl && accentScale !== 1 && { fontSize: Math.round(fit.fontSize * accentScale) }),
                }}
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
