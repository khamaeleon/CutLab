import { z } from 'zod';
import type { FormatId } from './timeline';

/** 글자 위치 조정(1080x1920 화면 기준, 포맷 기본 위치에서 위아래로 몇 px 옮겼는지) */
export const LayoutSchema = z.object({
  titleDy: z.number().int().min(-1200).max(1200).optional(),
  subtitleDy: z.number().int().min(-1200).max(1200).optional(),
  bottomDy: z.number().int().min(-1200).max(1200).optional(),
  videoDy: z.number().int().min(-1200).max(1200).optional(),
  /** 영상 칸 안에서 원본의 어디를 보여 줄지(0=왼쪽/위, 0.5=가운데, 1=오른쪽/아래) */
  focusX: z.number().min(0).max(1).optional(),
  focusY: z.number().min(0).max(1).optional(),
  /** 배경색(#rrggbb). 없으면 포맷 기본(스토리: 검정, 명작 메시지: 극장풍 그림) */
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});
export type Layout = z.infer<typeof LayoutSchema>;

/** 포맷별 기본 위치(위쪽 y). 명작 메시지는 하단 제목이 없다. */
export const LAYOUT_BASE: Record<FormatId, { titleY: number; subtitleY: number; bottomY: number | null; videoY: number; videoH: number; background: string | null }> = {
  'story-recap': { titleY: 110, subtitleY: 1400, bottomY: 1680, videoY: 360, videoH: 1240, background: '#000000' },
  'movie-message': { titleY: 200, subtitleY: 1420, bottomY: null, videoY: 520, videoH: 1080, background: null },
};
/** 배경색 고르기 견본 */
export const BACKGROUNDS = [
  { id: '#000000', label: '검정' },
  { id: '#ffffff', label: '흰색' },
  { id: '#0b1f3a', label: '남색' },
  { id: '#3a0b14', label: '버건디' },
  { id: '#1f2328', label: '진회색' },
  { id: '#f3ead8', label: '크림' },
] as const;
/** 화면 밖으로 나가지 않게 하는 범위 */
export const LAYOUT_LIMITS = { title: [40, 900], subtitle: [700, 1780], bottom: [1200, 1820] } as const;

const clamp = (n: number, [a, b]: readonly [number, number]) => Math.min(b, Math.max(a, Math.round(n)));

export function layoutY(format: FormatId, l: Layout = {}) {
  const b = LAYOUT_BASE[format];
  return {
    videoY: clamp(b.videoY + (l.videoDy ?? 0), [0, 1920 - b.videoH]),
    videoH: b.videoH,
    background: l.background ?? b.background,
    titleY: clamp(b.titleY + (l.titleDy ?? 0), LAYOUT_LIMITS.title),
    subtitleY: clamp(b.subtitleY + (l.subtitleDy ?? 0), LAYOUT_LIMITS.subtitle),
    bottomY: b.bottomY === null ? null : clamp(b.bottomY + (l.bottomDy ?? 0), LAYOUT_LIMITS.bottom),
  };
}

/** 원본(cw×ch)을 칸(W×H)에 꽉 채울 때의 배율·위치. focus로 보여 줄 부분을 정하고, 빈 곳(검은 띠)이 생기지 않게 막는다. visible은 원본 중 보이는 비율. */
export function coverRect(cw: number, ch: number, W: number, H: number, fx = 0.5, fy = 0.5) {
  const scale = Math.max(W / cw, H / ch);
  const slackX = cw * scale - W;
  const slackY = ch * scale - H;
  const tx = slackX > 0.001 ? -slackX * Math.min(1, Math.max(0, fx)) : W / 2 - (cw / 2) * scale;
  const ty = slackY > 0.001 ? -slackY * Math.min(1, Math.max(0, fy)) : H / 2 - (ch / 2) * scale;
  return { scale, tx: tx === 0 ? 0 : tx, ty: ty === 0 ? 0 : ty, visible: { w: Math.min(1, W / (cw * scale)), h: Math.min(1, H / (ch * scale)) } };
}
