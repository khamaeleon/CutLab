import React from 'react';
import { continueRender, delayRender } from 'remotion';
import { layoutY, type Timeline } from '@cutlab/core';
import { loadFonts } from '../fonts';
import { BADGE_OVER, CornerBadge } from './Branding';
import { resolveSrc } from './VideoBox';

/**
 * 코너 배지만 투명 배경에 그린다(CapCut 내보내기에서 사진 층으로 얹는다). 등장 애니메이션이 끝난 모습.
 * 글꼴(CSS)을 불러오므로 서버가 직접 가져다 쓰는 Branding.tsx와 따로 둔다.
 */
export const ChannelBadgeStill: React.FC<{ timeline: Timeline; channelLogoSrc?: string }> = ({ timeline: t, channelLogoSrc }) => {
  const [handle] = React.useState(() => delayRender('fonts'));
  React.useEffect(() => { loadFonts(['Black Han Sans']).finally(() => continueRender(handle)); }, [handle]);
  const b = t.branding;
  if (!b) return null;
  const y = layoutY(t.format, t.layout, t.editingPreset);
  return <CornerBadge name={b.name} logo={channelLogoSrc ? resolveSrc(channelLogoSrc) : undefined} top={y.videoY - BADGE_OVER} />;
};
