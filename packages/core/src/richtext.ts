export type RichPart = { text: string; hl: boolean };

/** "[강조]" 표기를 강조 구간으로 나눈다. 짝이 없는 대괄호는 글자 그대로 둔다. */
export function parseRich(s: string): RichPart[] {
  const parts: RichPart[] = [];
  const re = /\[([^\[\]]+)\]/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) parts.push({ text: s.slice(last, m.index), hl: false });
    parts.push({ text: m[1], hl: true });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last), hl: false });
  return parts;
}
