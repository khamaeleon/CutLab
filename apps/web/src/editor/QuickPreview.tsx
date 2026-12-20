import React, { useMemo } from 'react';
import { brandingSfx } from '@cutlab/templates/src/components/Branding';
import { transitionSfx } from '@cutlab/templates/src/components/Transitions';
import { Player } from '@remotion/player';
import { fitToNarration, totalDuration, type Layout, type Timeline } from '@cutlab/core';
import { Short } from '@cutlab/templates/src/Short';
import { buildSubtitles } from '@cutlab/templates/src/fit';
import type { ShortProps } from '@cutlab/templates/src/types';
import { fileUrl, sfxUrl, type Detail } from '../api';
import { PreviewLayoutOverlay } from './PreviewLayoutOverlay';

/** 바로 만들기 편집 중 완성 영상 자리에 띄우는 실시간 미리보기(편집실과 같은 Player). 제목·자막·영상을 끌어 옮길 수 있다. */
export const QuickPreview: React.FC<{ id: string; detail: Detail; draft: Timeline; onLayout: (l: Layout | undefined) => void }> = ({ id, detail, draft, onLayout }) => {
  const props: ShortProps = useMemo(() => {
    const t = fitToNarration(draft).timeline;
    const audioSrcs: Record<string, string> = {};
    for (const s of t.segments) if (s.type !== 'dialogue' && s.audio) audioSrcs[s.id] = fileUrl(id, s.audio.file);
    const sfxSrcs: ShortProps['sfxSrcs'] = {};
    for (const s of t.segments) for (const x of s.sfx ?? []) sfxSrcs[x.name] = sfxUrl(x.name);
    for (const x of [...brandingSfx(t), ...transitionSfx(t)]) sfxSrcs[x.name] = sfxUrl(x.name);
    return {
      timeline: t, videoSrc: fileUrl(id, 'proxy.mp4'), audioSrcs, ...(t.music && { musicSrc: fileUrl(id, t.music.file) }), ...(t.workLogo && { workLogoSrc: fileUrl(id, t.workLogo.file) }), ...(t.workPoster && { workPosterSrc: fileUrl(id, t.workPoster.file) }), ...(t.branding?.logo && { channelLogoSrc: fileUrl(id, t.branding.logo) }), ...(t.branding?.voice && { endCardVoiceSrc: fileUrl(id, t.branding.voice.file) }), ...(t.branding?.outro && { outroSrc: fileUrl(id, t.branding.outro) }), ...(t.branding?.introMusic && { introMusicSrc: fileUrl(id, t.branding.introMusic.file) }),
      subtitles: buildSubtitles(t, detail.utterances ?? []), sfxSrcs, channel: detail.channel,
    };
  }, [draft, id, detail.utterances, detail.channel]);
  const total = totalDuration(props.timeline);
  return (
    <div className="capcut-player-wrap quick-preview" aria-label="편집 미리보기">
      <Player
        component={Short as unknown as React.FC<Record<string, unknown>>}
        inputProps={props as unknown as Record<string, unknown>}
        durationInFrames={Math.max(1, Math.ceil(total * 30))}
        compositionWidth={1080}
        compositionHeight={1920}
        fps={30}
        controls
        style={{ width: '100%', aspectRatio: '9 / 16' }}
      />
      <PreviewLayoutOverlay format={draft.format} layout={draft.layout} preset={draft.editingPreset} onChange={onLayout} />
    </div>
  );
};
