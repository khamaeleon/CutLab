import type { Cue } from './fit';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

function stamp(sec: number): string {
  const ms = Math.round(Math.max(0, sec) * 1000);
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

/** 자막 목록을 SRT 문서로. 강조 표기 [단어]는 괄호를 뗀다. CapCut 등 편집기에서 불러올 수 있다. */
export function toSrt(cues: Cue[]): string {
  return cues
    .map((c) => ({ ...c, text: c.text.replace(/\[([^\[\]]+)\]/g, '$1').trim() }))
    .filter((c) => c.text && c.end > c.start)
    .map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`)
    .join('\n');
}
