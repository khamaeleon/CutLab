import { segmentDuration, type Timeline, type Utterance, dropHallucinations } from '@cutlab/core';

export type FitOptions = { maxWidth: number; base: number; min: number; maxLines: number };
export type FitResult = { lines: string[]; fontSize: number; overflow: boolean };
/** kind: 내레이션 자막인지 원본 대사 자막인지(화면에서 색과 글꼴로 구별한다) */
export type Cue = { id?: string; start: number; end: number; text: string; kind?: 'narration' | 'dialogue' };

/** 글자 폭 추정(em 단위). 한글·한자는 1em, 영숫자 약 0.58em, 공백 0.3em. */
function charEm(ch: string): number {
  if (ch === ' ') return 0.3;
  if (/[ᄀ-ᇿ㄰-㆏가-힯一-鿿　-〿぀-ヿ＀-｠]/.test(ch)) return 1;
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

/** 타임라인 출력 시간 기준 자막 목록. 내레이션은 문장별(글자 수 비율), 대사는 STT 결과(지어낸 인식 결과는 뺀다).
 * 바로 만들기(참고 스타일)는 내레이션 구간 밑에 깔리는 원본 대사도 대사 자막으로 함께 넣는다(내레이션 자막과 자리가 다르다). */
export function buildSubtitles(t: Timeline, rawUtterances: Utterance[]): Cue[] {
  const utterances = dropHallucinations(rawUtterances);
  const dialogueIn = (seg: { src: [number, number]; effect?: { speed?: number } }, cursor: number) => {
    const out: Cue[] = [];
    const [a, b] = seg.src;
    const k = 1 / (seg.effect?.speed ?? 1);
    for (const u of utterances) {
      if (u.end <= a || u.start >= b) continue;
      // 장면 끝에 살짝 걸친 조각(0.25초 미만)은 한두 프레임만 깜빡이므로 넣지 않는다
      if (Math.min(u.end, b) - Math.max(u.start, a) < 0.25) continue;
      out.push({ start: cursor + (Math.max(u.start, a) - a) * k, end: cursor + (Math.min(u.end, b) - a) * k, text: u.text, kind: 'dialogue' });
    }
    return out;
  };
  const cues: Cue[] = [];
  let cursor = 0;
  for (const seg of t.segments) {
    const firstCue = cues.length;
    const dur = segmentDuration(seg);
    if (seg.type === 'dialogue') {
      if (seg.caption) {
        cues.push({ start: cursor, end: cursor + dur, text: seg.caption, kind: 'dialogue' });
      } else {
        cues.push(...dialogueIn(seg, cursor));
      }
    } else if (seg.narration && seg.caption !== '') {
      const spoken = t.narrationMode === 'caption' || seg.narrationMuted ? dur : Math.min(dur, seg.audio ? seg.audio.durationMs / 1000 : dur);
      const custom = seg.caption && seg.caption !== 'auto';
      const parts = custom ? [seg.caption as string] : splitSentences(seg.narration);
      const total = parts.reduce((n, p) => n + p.length, 0) || 1;
      let at = cursor;
      for (const p of parts) {
        const len = (spoken * p.length) / total;
        cues.push({ start: at, end: at + len, text: p, kind: 'narration' });
        at += len;
      }
      // 내레이션 자막 뒤에 붙여 기존 자막 번호(수정 내용)가 그대로 맞게 한다
      if (t.editingPreset === 'reference-story' && seg.type === 'narrate') cues.push(...dialogueIn(seg, cursor));
    }
    if (t.editingPreset) for (let i = firstCue; i < cues.length; i++) cues[i].id = `${seg.id}:${i - firstCue}`;
    cursor += dur;
  }
  const applyOverrides = (items: Cue[]) => [...items, ...(t.customSubtitles ?? [])]
    .map((cue) => ({ ...cue, text: cue.id && t.subtitleOverrides?.[cue.id] !== undefined ? t.subtitleOverrides[cue.id] : cue.text }))
    .sort((a, b) => a.start - b.start);
  if (!t.editingPreset) return applyOverrides(cues);
  // 단어와 강조 표기를 보존하면서 읽기 짧은 구절로 나눈다.
  return applyOverrides(cues.flatMap((cue) => {
    const words = cue.text.match(/\[[^\]]+\]|[^\s]+/g) ?? [];
    const parts: string[] = [];
    let part = '';
    for (const word of words) {
      if (part && (part + ' ' + word).length > 18) { parts.push(part); part = ''; }
      part = part ? part + ' ' + word : word;
      // 긴 문장은 쉼표에서 먼저 끊는다(「…가해자에겐, 더」처럼 한 단어만 앞 구절에 붙지 않게)
      if (cue.text.length > 18 && word.endsWith(',') && part.length >= 6) { parts.push(part); part = ''; }
    }
    if (part) parts.push(part);
    if (parts.length < 2) {
      const text = cue.text.includes('[') ? cue.text : cue.text.replace(
        /(?:\d+[\d,]*[억만천원%]?|배신|위험|분노|사랑|갈등|비밀|반전|돈)/,
        (word) => '[' + word + ']',
      );
      return [{ ...cue, text }];
    }
    const total = parts.reduce((n, v) => n + v.length, 0);
    let at = cue.start;
    return parts.map((text, index) => {
      const start = at;
      at += (cue.end - cue.start) * text.length / total;
      const highlighted = text.includes('[') ? text : text.replace(
        /(?:\d+[\d,]*[억만천원%]?|배신|위험|분노|사랑|갈등|비밀|반전|돈)/,
        (word) => '[' + word + ']',
      );
      return { ...cue, id: `${cue.id}:${index}`, start, end: at, text: highlighted };
    });
  }));
}

const LAYOUT = {
  'story-recap': { title: [92, 60], work: [72, 48], sub: 64 },
  'movie-message': { title: [84, 56], work: null, sub: 60 },
} as const;
const strip = (s: string) => s.replace(/\[([^\[\]]+)\]/g, '$1');

/** 레이아웃 크기 기준으로 최소 글자 크기에서도 넘치는 텍스트의 이름 목록. */
export function findTextOverflow(t: Timeline, cues: Cue[]): string[] {
  const L = LAYOUT[t.format];
  const out: string[] = [];
  t.title.forEach((line, i) => {
    if (fitLines(strip(line), { maxWidth: 980, base: L.title[0], min: L.title[1], maxLines: 1 }).overflow) out.push(`제목 ${i + 1}줄`);
  });
  if (L.work && fitLines(t.workTitle, { maxWidth: 980, base: L.work[0], min: L.work[1], maxLines: 1 }).overflow) out.push('작품명');
  for (const c of cues) {
    if (fitLines(strip(c.text), { maxWidth: 960, base: L.sub, min: 44, maxLines: 2 }).overflow) out.push(`자막 ${c.start.toFixed(1)}초`);
  }
  return out;
}
