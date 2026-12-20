import type { FormatId, SfxName, Timeline } from '@cutlab/core';
import type { Cue } from './fit';

export type ShortProps = {
  timeline: Timeline;
  /** 크롭된 프록시 영상. 상대 경로면 staticFile, http(s)/절대 경로면 그대로 쓴다. */
  videoSrc: string;
  /** segment id → 내레이션 음성 파일 */
  audioSrcs: Record<string, string>;
  subtitles: Cue[];
  /** 명작 메시지 배경 이미지(선택) */
  frameImage?: string;
  /** 효과음 이름 → 파일(프로젝트 폴더 기준) */
  sfxSrcs?: Partial<Record<SfxName, string>>;
  /** 채널 로고 파일(timeline.branding.logo가 있을 때) */
  channelLogoSrc?: string;
  /** 엔딩 카드 내레이션·채널 엔딩 음악 파일(timeline.branding.voice·outro가 있을 때) */
  endCardVoiceSrc?: string;
  outroSrc?: string;
  /** 채널 오프닝 음악 파일(timeline.branding.introMusic이 있을 때) */
  introMusicSrc?: string;
  /** 최하단 작품 로고 파일(timeline.workLogo가 있을 때) */
  workLogoSrc?: string;
  /** 작품 포스터(명대사 소개 화면) */
  workPosterSrc?: string;
  /** 배경음악 파일(timeline.music이 있을 때) */
  musicSrc?: string;
  /** 댓글 카드에 쓰는 채널 정보 */
  channel?: { name: string; icon?: string };
};

export type ThumbProps = { image: string; text: [string, string]; format: FormatId; channelName?: string };

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const SUB_YELLOW = '#FFD600';
