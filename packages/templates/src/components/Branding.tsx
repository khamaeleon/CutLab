import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, useCurrentFrame } from 'remotion';
import { AUDIO_LEVELS, END_CARD_VOICE_AT, OUTRO_LEAD_SEC, contentDuration, dbToGain, layoutY, segmentDuration, type SfxName, type Timeline } from '@cutlab/core';
import { FPS } from '../types';
import { resolveSrc } from './VideoBox';

const GOLD = '#e8c27a';
const INK = '#f5ead6';
const GROUND = '#14100b';
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/** 오프닝 띠가 시작되는 때(첫 구간 = 훅이 끝나는 때, 초) */
export const introAt = (t: Timeline) => (t.segments[0] ? segmentDuration(t.segments[0]) : 0);
/** 오프닝 띠 길이(초). 끝나면 코너 배지가 남는다 */
export const INTRO_SEC = 1.25;

/** 브랜딩에 쓰는 효과음(때는 초): 오프닝 휙·딱, 엔딩 휙·딸깍·딸깍·띵 */
export function brandingSfx(t: Timeline): Array<{ name: SfxName; at: number }> {
  const b = t.branding;
  if (!b) return [];
  const out: Array<{ name: SfxName; at: number }> = [];
  if (b.intro && b.introStyle !== 'badge') out.push({ name: 'whoosh', at: introAt(t) }, { name: 'pop', at: introAt(t) + 0.35 });
  if (b.endCard) {
    const end = contentDuration(t);
    out.push({ name: 'whoosh', at: end }, { name: 'click', at: end + 1.15 }, { name: 'click', at: end + 1.9 }, { name: 'ding', at: end + 2.05 });
  }
  return out;
}

/** 채널 오프닝(훅 뒤 필름 띠 → 코너 배지)과 엔딩 카드(좋아요·구독). 시안 B */
export const Branding: React.FC<{ t: Timeline; logoSrc?: string; sfxSrcs?: Partial<Record<SfxName, string>>; voiceSrc?: string; outroSrc?: string; introMusicSrc?: string }> = ({ t, logoSrc, sfxSrcs, voiceSrc, outroSrc, introMusicSrc }) => {
  const b = t.branding;
  if (!b) return null;
  const y = layoutY(t.format, t.layout, t.editingPreset);
  const at = introAt(t);
  const end = contentDuration(t);
  const logo = logoSrc ? resolveSrc(logoSrc) : undefined;
  return (
    <>
      {/* 배지만: 필름 띠 없이 처음부터 코너 배지 */}
      {b.intro && b.introStyle === 'badge' && (
        <Sequence from={0} durationInFrames={Math.max(1, Math.round(end * FPS))} layout="none">
          <CornerBadge name={b.name} logo={logo} top={y.videoY - BADGE_OVER} />
        </Sequence>
      )}
      {b.intro && b.introStyle !== 'badge' && end - at > INTRO_SEC && (
        <>
          <Sequence from={Math.round(at * FPS)} durationInFrames={Math.round(INTRO_SEC * FPS)} layout="none">
            <IntroBand name={b.name} sub={b.tagline ?? b.handle} logo={logo} top={y.videoY + Math.round(y.videoH * 0.29)} />
          </Sequence>
          <Sequence from={Math.round((at + INTRO_SEC - 0.2) * FPS)} durationInFrames={Math.max(1, Math.round((end - at - INTRO_SEC + 0.2) * FPS))} layout="none">
            <CornerBadge name={b.name} logo={logo} top={y.videoY - BADGE_OVER} />
          </Sequence>
        </>
      )}
      {b.endCard && (
        <Sequence from={Math.round(end * FPS)} layout="none">
          <EndCard name={b.name} tagline={b.tagline} logo={logo} />
        </Sequence>
      )}
      {b.intro && b.introStyle !== 'badge' && introMusicSrc && b.introMusic && (
        <Sequence from={Math.round((at - b.introMusic.hitSec) * FPS)} layout="none">
          <IntroMusic src={introMusicSrc} hit={b.introMusic.hitSec} />
        </Sequence>
      )}
      {b.endCard && voiceSrc && b.voice && (
        <Sequence from={Math.round((end + END_CARD_VOICE_AT) * FPS)} layout="none">
          <Audio src={resolveSrc(voiceSrc)} />
        </Sequence>
      )}
      {b.endCard && outroSrc && (
        <Sequence from={Math.max(0, Math.round((end - OUTRO_LEAD_SEC) * FPS))} layout="none">
          <Outro src={outroSrc} duck={b.voice ? [OUTRO_LEAD_SEC + END_CARD_VOICE_AT, OUTRO_LEAD_SEC + END_CARD_VOICE_AT + b.voice.durationMs / 1000] : undefined} />
        </Sequence>
      )}
      {brandingSfx(t).map((c, i) => sfxSrcs?.[c.name] ? (
        <Sequence key={i} from={Math.round(c.at * FPS)} durationInFrames={FPS * 2} layout="none">
          <Audio src={resolveSrc(sfxSrcs[c.name]!)} volume={dbToGain(AUDIO_LEVELS.sfxDb)} />
        </Sequence>
      ) : null)}
    </>
  );
};

/** 채널 오프닝 음악: 훅 대사 밑에 낮게 깔리다가 한 방(hit, 필름 띠 시작)에 살짝 올라오고 2초에 걸쳐 빠진다 */
const IntroMusic: React.FC<{ src: string; hit: number }> = ({ src, hit }) => (
  <Audio src={resolveSrc(src)} volume={(f) => {
    const s = f / FPS;
    return interpolate(s, [0, 0.5, hit - 0.1, hit, hit + 0.4, hit + 2.2], [0, 0.35, 0.35, 0.5, 0.5, 0], clamp);
  }} />
);

/** 채널 엔딩 음악: 1초에 걸쳐 들어오고, 내레이션이 나오는 동안은 작게 깔린다 */
const Outro: React.FC<{ src: string; duck?: [number, number] }> = ({ src, duck }) => (
  <Audio src={resolveSrc(src)} volume={(f) => {
    const s = f / FPS;
    const fadeIn = interpolate(s, [0, 1], [0, 1], clamp);
    const ducked = duck ? interpolate(s, [duck[0] - 0.2, duck[0], duck[1], duck[1] + 0.4], [1, 0.4, 0.4, 1], clamp) : 1;
    return 0.6 * fadeIn * ducked;
  }} />
);

const Logo: React.FC<{ src?: string; size: number; name: string }> = ({ src, size, name }) => src
  ? <Img src={src} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flex: 'none' }} />
  : <div style={{ width: size, height: size, borderRadius: '50%', background: GOLD, color: GROUND, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Black Han Sans', fontSize: size * 0.4, flex: 'none' }}>{name.slice(0, 1)}</div>;

/** 화면을 가로지르는 필름 띠: 들어와서(0.25초) 슬레이트가 닫히고(0.35초) 머문 뒤 빠져나간다 */
const IntroBand: React.FC<{ name: string; sub?: string; logo?: string; top: number }> = ({ name, sub, logo, top }) => {
  const f = useCurrentFrame() / FPS;
  const x = interpolate(f, [0, 0.25, 0.95, INTRO_SEC], [-1100, 0, 0, 1100], clamp);
  const clap = interpolate(f, [0.2, 0.35], [-28, 0], clamp);
  const perf = `repeating-linear-gradient(90deg, ${GOLD}55 0 26px, transparent 26px 58px)`;
  return (
    <div style={{ position: 'absolute', left: 0, width: 1080, top, height: 300, transform: `translateX(${x}px)`, background: GROUND, borderTop: `8px solid ${GOLD}`, borderBottom: `8px solid ${GOLD}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 36, padding: '0 54px' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 10, height: 20, background: perf }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 10, height: 20, background: perf }} />
      <div style={{ position: 'relative', width: 165, height: 140, flex: 'none' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 165, height: 38, borderRadius: 4, background: `repeating-linear-gradient(135deg, ${INK} 0 22px, ${GROUND} 22px 44px)`, transformOrigin: '14px 100%', transform: `rotate(${clap}deg)` }} />
        <div style={{ position: 'absolute', left: 0, top: 44, width: 165, height: 96, boxSizing: 'border-box', border: `5px solid ${INK}`, borderRadius: 8, background: '#2a231a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Black Han Sans', fontSize: 42, color: '#ffd900' }}>콕!</div>
      </div>
      <Logo src={logo} size={187} name={name} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
        <div style={{ fontFamily: 'Black Han Sans', fontSize: 66, color: INK, whiteSpace: 'nowrap' }}>{name}</div>
        {sub && <div style={{ fontFamily: 'Pretendard', fontWeight: 700, fontSize: 30, color: '#c9b48a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</div>}
      </div>
    </div>
  );
};

/** 코너 배지 높이(px)와, 그중 영상 위로 걸치는 길이(아래쪽 절반쯤) */
export const BADGE_H = 91;
export const BADGE_OVER = 51;

/** 띠가 지나간 뒤 영상 왼쪽 위 모서리에 살짝 걸쳐 남는 채널 배지(테두리 없이 그림자로 띄운다) */
export const CornerBadge: React.FC<{ name: string; logo?: string; top: number }> = ({ name, logo, top }) => {
  const f = useCurrentFrame() / FPS;
  return (
    <div style={{ position: 'absolute', left: 27, top, height: BADGE_H, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 20, padding: '8px 32px 8px 8px', borderRadius: 999, background: '#1c1712', boxShadow: '0 8px 26px #000000b3', opacity: interpolate(f, [0, 0.25], [0, 1], clamp), transform: `translateX(${interpolate(f, [0, 0.3], [-64, 0], clamp)}px)` }}>
      <Logo src={logo} size={75} name={name} />
      <span style={{ fontFamily: 'Black Han Sans', fontSize: 37, color: INK }}>{name}</span>
    </div>
  );
};

const thumb = 'M7 10v11H3V10z M7 10l4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.6 21H7';

/** 마지막 3초: 어둡게 깔고 로고·채널 이름, 좋아요 → 구독 버튼이 차례로 눌린다 */
const EndCard: React.FC<{ name: string; tagline?: string; logo?: string }> = ({ name, tagline, logo }) => {
  const f = useCurrentFrame() / FPS;
  const fade = interpolate(f, [0, 0.35], [0, 1], clamp);
  const rise = interpolate(f, [0, 0.45], [60, 0], clamp);
  const liked = f >= 1.15;
  const subbed = f >= 1.9;
  const pop = interpolate(f, [1.15, 1.3, 1.45], [1, 1.2, 1], clamp);
  const cx = interpolate(f, [0.6, 1.05, 1.5, 1.8], [420, 0, 0, 438], clamp);
  const cy = interpolate(f, [0.6, 1.05], [320, 0], clamp);
  const press = (at: number) => interpolate(f, [at - 0.08, at, at + 0.1], [1, 0.82, 1], clamp);
  const bell = interpolate(f, [2.0, 2.1, 2.2, 2.3, 2.4], [0, 18, -16, 10, 0], clamp);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 38%, #3b2a12 0%, #0d0907 62%)`, opacity: fade }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 430, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 34, transform: `translateY(${rise}px)` }}>
        <div style={{ borderRadius: '50%', boxShadow: `0 0 90px ${GOLD}66` }}><Logo src={logo} size={400} name={name} /></div>
        <div style={{ fontFamily: 'Black Han Sans', fontSize: 92, color: INK }}>{name}</div>
        {tagline && <div style={{ fontFamily: 'Pretendard', fontWeight: 600, fontSize: 40, color: '#c9b48a' }}>{tagline}</div>}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1290, display: 'flex', justifyContent: 'center', gap: 38, transform: `translateY(${rise}px)` }}>
        <div style={{ width: 400, height: 144, borderRadius: 999, background: liked ? INK : '#2a2622', color: liked ? GROUND : INK, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, fontFamily: 'Pretendard', fontWeight: 800, fontSize: 46, transform: `scale(${pop})` }}>
          <svg width="58" height="58" viewBox="0 0 24 24" fill={liked ? GROUND : 'none'} stroke={liked ? GROUND : INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={thumb} /></svg>
          좋아요
        </div>
        <div style={{ width: 400, height: 144, borderRadius: 999, background: subbed ? '#3a3632' : '#ff0033', color: subbed ? INK : '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20, fontFamily: 'Pretendard', fontWeight: 800, fontSize: 46 }}>
          {subbed && <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${bell}deg)`, transformOrigin: '50% 10%' }}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>}
          {subbed ? '구독중' : '구독'}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 245, top: 1370, transform: `translate(${cx}px, ${cy}px) scale(${f < 1.6 ? press(1.15) : press(1.9)})`, opacity: interpolate(f, [0.5, 0.7, 2.4, 2.7], [0, 1, 1, 0], clamp) }}>
        <svg width="92" height="92" viewBox="0 0 24 24" fill="#ffffff" stroke="#000000" strokeWidth="1.2" strokeLinejoin="round"><path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10l.1-1.1a1.5 1.5 0 0 1 3 .2V11a1.5 1.5 0 0 1 3 0v4.5c0 3.6-2.6 6.5-6.2 6.5h-.6c-2 0-3.5-.9-4.6-2.4L4.3 15.3a1.6 1.6 0 0 1 2.4-2l2.3 2.2z" /></svg>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1530, textAlign: 'center', fontFamily: 'Pretendard', fontWeight: 600, fontSize: 40, color: '#d8c8aa', opacity: fade }}>다음 명장면도 놓치지 마세요</div>
    </AbsoluteFill>
  );
};
