import { segmentDuration, type Timeline, type Utterance } from '@cutlab/core';

export type FitOptions = { maxWidth: number; base: number; min: number; maxLines: number };
export type FitResult = { lines: string[]; fontSize: number; overflow: boolean };
export type Cue = { start: number; end: number; text: string };

/** 글자 폭 추정(em 단위). 한글·한자는 1em, 영숫자 약 0.58em, 공백 0.3em. */
function charEm(ch: string): number {
  if (ch === ' ') return 0.3;
  if (/[ᄀ-ᇿ㄰-㆏가-힯一-鿿　-〿]/.test(ch)) return 1;
  if (/[.,!?'"·:;()\-…~]/.test(ch)) return 0.38;
  return 0.58;
}
export const textWidth = (s: string, size: number) => [...s].reduce((w, c) => w + charEm(c) * size, 0);

function wrap(text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let cur = '';
  const push = () => {
    if (cur) lines.push(cur);
    cur = '';
  };
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const cand = cur ? `${cur} ${word}` : word;
    if (textWidth(cand, size) <= maxWidth) {
      cur = cand;
      continue;
    }
    push();
    if (textWidth(word, size) <= maxWidth) {
      cur = word;
      continue;
    }
    for (const ch of word) {
      if (textWidth(cur + ch, size) > maxWidth) push();
      cur += ch;
    }
  }
  push();
  return lines;
}

/** 줄바꿈과 글자 크기 축소로 maxLines 안에 맞춘다. 최소 크기로도 넘치면 overflow. */
export function fitLines(text: string, o: FitOptions): FitResult {
  for (let size = o.base; size >= o.min; size -= 2) {
    const lines = wrap(text, size, o.maxWidth);
    if (lines.length <= o.maxLines) return { lines, fontSize: size, overflow: false };
  }
  const lines = wrap(text, o.min, o.maxWidth);
  const kept = lines.slice(0, o.maxLines - 1);
  kept.push(lines.slice(o.maxLines - 1).join(' '));
  return { lines: kept, fontSize: o.min, overflow: true };
}

const splitSentences = (s: string) =>
  s
    .split(/(?<=[.?!…])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);

/** 타임라인 출력 시간 기준 자막 목록. 내레이션은 문장별(글자 수 비율), 대사는 STT 결과. */
export function buildSubtitles(t: Timeline, utterances: Utterance[]): Cue[] {
  const cues: Cue[] = [];
  let cursor = 0;
  for (const seg of t.segments) {
    const dur = segmentDuration(seg);
    if (seg.type === 'dialogue') {
      if (seg.caption) {
        cues.push({ start: cursor, end: cursor + dur, text: seg.caption });
      } else {
        const [a, b] = seg.src;
        for (const u of utterances) {
          if (u.end <= a || u.start >= b) continue;
          cues.push({ start: cursor + Math.max(u.start, a) - a, end: cursor + Math.min(u.end, b) - a, text: u.text });
        }
      }
    } else if (seg.narration && seg.caption !== '') {
      const spoken = Math.min(dur, seg.audio ? seg.audio.durationMs / 1000 : dur);
      const custom = seg.caption && seg.caption !== 'auto';
      const parts = custom ? [seg.caption as string] : splitSentences(seg.narration);
      const total = parts.reduce((n, p) => n + p.length, 0) || 1;
      let at = cursor;
      for (const p of parts) {
        const len = (spoken * p.length) / total;
        cues.push({ start: at, end: at + len, text: p });
        at += len;
      }
    }
    cursor += dur;
  }
  return cues;
}
