export type Extras = { commentCard: boolean; sfx: boolean; fx: boolean };

export type Settings = {
  channelName: string;
  /** 설정 폴더 안 아이콘 파일 이름(선택) */
  channelIcon?: string;
  /** 업로드 예약 시간(HH:mm, Asia/Seoul) */
  uploadSlots: string[];
  extras: Extras;
};

export const DEFAULT_SETTINGS: Settings = {
  channelName: '내 채널',
  uploadSlots: ['08:00', '19:00'],
  extras: { commentCard: true, sfx: true, fx: true },
};
