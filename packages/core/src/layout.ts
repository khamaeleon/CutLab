import { z } from 'zod';
import type { FormatId } from './timeline';

/** 글자 위치 조정(1080x1920 화면 기준, 포맷 기본 위치에서 위아래로 몇 px 옮겼는지) */
export const LayoutSchema = z.object({
  showTitle: z.boolean().optional(),
  showSubtitles: z.boolean().optional(),
  titleFont: z.enum(['Black Han Sans', 'Pretendard']).optional(),
  titleSize: z.number().int().min(24).max(180).optional(),
  subtitleFont: z.enum(['Black Han Sans', 'Pretendard']).optional(),
  subtitleSize: z.number().int().min(18).max(120).optional(),
  bottomFont: z.enum(['Black Han Sans', 'Pretendard']).optional(),
  bottomSize: z.number().int().min(18).max(120).optional(),
  titleDy: z.number().int().min(-1200).max(1200).optional(),
  subtitleDy: z.number().int().min(-1200).max(1200).optional(),
  bottomDy: z.number().int().min(-1200).max(1200).optional(),
  videoDy: z.number().int().min(-1200).max(1200).optional(),
  /** 영상 칸 안에서 원본의 어디를 보여 줄지(0=왼쪽/위, 0.5=가운데, 1=오른쪽/아래) */
  focusX: z.number().min(0).max(1).optional(),
  focusY: z.number().min(0).max(1).optional(),
  /** 글자 색(#rrggbb): 상단 제목, 제목의 [강조] 단어, 자막, 하단 제목 */
  titleColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  subtitleColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** 원본 대사 자막 색. 내레이션 자막(subtitleColor)과 구별한다 */
  dialogueColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  bottomColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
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

/** 포맷별 기본 글자 색 */
export const TEXT_COLORS: Record<FormatId, { titleColor: string; accentColor: string; subtitleColor: string; dialogueColor: string; bottomColor: string }> = {
  'story-recap': { titleColor: '#ffffff', accentColor: '#ff3b30', subtitleColor: '#ffd600', dialogueColor: '#ffffff', bottomColor: '#ffffff' },
  'movie-message': { titleColor: '#ffffff', accentColor: '#ffd600', subtitleColor: '#ffd600', dialogueColor: '#ffffff', bottomColor: '#ffffff' },
};
/** 글자 색 견본 */
export const TEXT_SWATCHES = [
  { id: '#ffffff', label: '흰색' },
  { id: '#ffd600', label: '노랑' },
  { id: '#ff3b30', label: '빨강' },
  { id: '#5ce1e6', label: '하늘' },
  { id: '#7ee787', label: '연두' },
  { id: '#111111', label: '검정' },
] as const;

export function layoutY(format: FormatId, l: Layout = {}, preset?: 'reference-story') {
  const b = preset === 'reference-story'
    ? { titleY: 160, subtitleY: 1240, bottomY: null, videoY: 620, videoH: 640, background: '#000000' }
    : LAYOUT_BASE[format];
  const c = TEXT_COLORS[format];
  return {
    titleFont: l.titleFont ?? 'Black Han Sans',
    titleSize: l.titleSize ?? (format === 'story-recap' ? 92 : 84),
    subtitleFont: l.subtitleFont ?? 'Pretendard',
    /** 내레이션 자막 글꼴. 글꼴을 직접 고르지 않았으면 대사(Pretendard)와 다른 굵은 글꼴로 구별한다 */
    narrationFont: l.subtitleFont ?? (preset === 'reference-story' ? 'Pretendard' : 'Black Han Sans'),
    subtitleSize: l.subtitleSize ?? (format === 'story-recap' ? 64 : 60),
    bottomFont: l.bottomFont ?? 'Black Han Sans',
    bottomSize: l.bottomSize ?? 72,
    titleColor: l.titleColor ?? c.titleColor,
    accentColor: l.accentColor ?? c.accentColor,
    subtitleColor: l.subtitleColor ?? (preset === 'reference-story' ? '#ffffff' : c.subtitleColor),
    dialogueColor: l.dialogueColor ?? (preset === 'reference-story' ? l.subtitleColor ?? '#ffffff' : c.dialogueColor),
    bottomColor: l.bottomColor ?? c.bottomColor,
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
