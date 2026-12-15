import { FX_TYPES, SFX_NAMES, type Extras, type FxType, type Rect, type Segment, type SfxName } from '@cutlab/core';

/** AI가 돌려주는 구간(Structured Outputs용 평평한 형태). freeze의 길이는 end - start. */
export type RawSegment = {
  type: 'narrate' | 'dialogue' | 'freeze';
  start: number;
  end: number;
  narration: string | null;
  caption: string | null;
  zoomTo: [number, number, number, number] | null;
  fx?: Array<{ type: string; at: number }> | null;
  sfx?: Array<{ name: string; at: number }> | null;
};

const ON: Extras = { commentCard: true, sfx: true, fx: true };

/** 구간 안 상대 시각의 효과·효과음. 꺼졌거나 알 수 없는 이름은 버린다. */
function extrasOf(s: RawSegment, extras: Extras) {
  const fx = extras.fx
    ? (s.fx ?? []).filter((f) => (FX_TYPES as readonly string[]).includes(f.type) && Number.isFinite(f.at)).map((f) => ({ type: f.type as FxType, at: r3(Math.max(0, f.at)) }))
    : [];
  const sfx = extras.sfx
    ? (s.sfx ?? []).filter((f) => (SFX_NAMES as readonly string[]).includes(f.name) && Number.isFinite(f.at)).map((f) => ({ name: f.name as SfxName, at: r3(Math.max(0, f.at)) }))
    : [];
  return { ...(fx.length && { fx }), ...(sfx.length && { sfx }) };
}

const MIN_LEN = 0.5;
const FREEZE_MAX = 6;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

function clampRect(r: Rect, w: number, h: number): Rect {
  const rw = clamp(r[2], 100, w);
  const rh = clamp(r[3], 100, h);
  return [clamp(r[0], 0, w - rw), clamp(r[1], 0, h - rh), rw, rh];
}

/** 시간 범위 정리, 정렬, 겹침 제거, 너무 짧은 구간 제거, 좌표 보정 후 id를 s1부터 붙인다. */
export function sanitize(raw: RawSegment[], ctx: { duration: number; cropW: number; cropH: number; extras?: Extras }): Segment[] {
  const items = raw
    .map((s) => ({ ...s, start: clamp(Number(s.start) || 0, 0, ctx.duration), end: clamp(Number(s.end) || 0, 0, ctx.duration) }))
    .sort((a, b) => a.start - b.start);

  const out: Segment[] = [];
  let lastEnd = 0;
  let narrationBlocks = 0;
  for (const s of items) {
    let narration = s.narration?.trim() || '';
    if (narration) {
      narrationBlocks++;
      if (narrationBlocks > 5) narration = '';
    }
    const caption = s.caption?.trim() || undefined;
    const effect = s.zoomTo ? { zoomTo: clampRect(s.zoomTo, ctx.cropW, ctx.cropH) } : undefined;
    const id = `s${out.length + 1}`;
    const ex = extrasOf(s, ctx.extras ?? ON);
    if (s.type === 'freeze') {
      const dur = clamp(s.end - s.start, MIN_LEN, FREEZE_MAX);
      out.push({ id, type: 'freeze', src: r3(s.start), dur: r3(dur), ...(narration && { narration }), ...(caption && { caption }), ...(effect && { effect }), ...ex });
      continue;
    }
    const start = Math.max(s.start, lastEnd);
    if (s.end - start < MIN_LEN) continue;
    const src: [number, number] = [r3(start), r3(s.end)];
    lastEnd = s.end;
    if (s.type === 'narrate' && narration) {
      out.push({ id, type: 'narrate', src, narration, caption: caption ?? 'auto', ...(effect && { effect }), ...ex });
    } else {
      out.push({ id, type: 'dialogue', src, ...(caption && { caption }), ...(effect && { effect }), ...ex });
    }
  }
  return out;
}
