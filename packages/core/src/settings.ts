import type { Layout } from './layout';

export type Extras = { commentCard: boolean; sfx: boolean; fx: boolean };

/** 화면 구성 템플릿: 참고 숏츠를 보며 맞춘 위치·색·배경을 이름 붙여 저장한다 */
export type LayoutTemplate = {
  id: string;
  name: string;
  layout: Layout;
  /** 보며 맞춘 참고 숏츠(정보만) */
  source?: { videoId: string; title: string; channel: string };
};

export type Settings = {
  channelName: string;
  /** 설정 폴더 안 아이콘 파일 이름(선택) */
  channelIcon?: string;
  /** 채널 핸들(@cokview)과 한 줄 소개(오프닝 띠·엔딩 카드에 씀) */
  channelHandle?: string;
  channelTagline?: string;
  /** 바로 만들기 영상에 채널 오프닝(훅 뒤 필름 띠 + 코너 배지)·엔딩 카드(좋아요·구독)를 넣을지 */
  branding: { intro: boolean; endCard: boolean };
  /** 업로드 예약 시간(HH:mm, Asia/Seoul) */
  uploadSlots: string[];
  extras: Extras;
  /** “내 폴더에서 고르기”에 보여 줄 영상 폴더(절대 경로 또는 ~/...) */
  watchFolders: string[];
  layoutTemplates: LayoutTemplate[];
};

export const DEFAULT_SETTINGS: Settings = {
  channelName: '내 채널',
  uploadSlots: ['08:00', '19:00'],
  branding: { intro: false, endCard: false },
  extras: { commentCard: true, sfx: true, fx: true },
  watchFolders: ['~/Movies'],
  layoutTemplates: [],
};
