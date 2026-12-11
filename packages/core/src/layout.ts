import { z } from 'zod';
import type { FormatId } from './timeline';

/** 글자 위치 조정(1080x1920 화면 기준, 포맷 기본 위치에서 위아래로 몇 px 옮겼는지) */
export const LayoutSchema = z.object({
  titleDy: z.number().int().min(-1200).max(1200).optional(),
  subtitleDy: z.number().int().min(-1200).max(1200).optional(),
  bottomDy: z.number().int().min(-1200).max(1200).optional(),
});
export type Layout = z.infer<typeof LayoutSchema>;

/** 포맷별 기본 위치(위쪽 y). 명작 메시지는 하단 제목이 없다. */
export const LAYOUT_BASE: Record<FormatId, { titleY: number; subtitleY: number; bottomY: number | null }> = {
  'story-recap': { titleY: 110, subtitleY: 1400, bottomY: 1680 },
  'movie-message': { titleY: 200, subtitleY: 1420, bottomY: null },
};
/** 화면 밖으로 나가지 않게 하는 범위 */
export const LAYOUT_LIMITS = { title: [40, 900], subtitle: [700, 1780], bottom: [1200, 1820] } as const;

const clamp = (n: number, [a, b]: readonly [number, number]) => Math.min(b, Math.max(a, Math.round(n)));

export function layoutY(format: FormatId, l: Layout = {}): { titleY: number; subtitleY: number; bottomY: number | null } {
  const b = LAYOUT_BASE[format];
  return {
    titleY: clamp(b.titleY + (l.titleDy ?? 0), LAYOUT_LIMITS.title),
    subtitleY: clamp(b.subtitleY + (l.subtitleDy ?? 0), LAYOUT_LIMITS.subtitle),
    bottomY: b.bottomY === null ? null : clamp(b.bottomY + (l.bottomDy ?? 0), LAYOUT_LIMITS.bottom),
  };
}
