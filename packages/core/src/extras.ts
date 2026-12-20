export const SFX_NAMES = ['whoosh', 'swish', 'pop', 'ding', 'click', 'tick', 'boom', 'rise', 'reveal'] as const;
export type SfxName = (typeof SFX_NAMES)[number];
export const SFX_LABELS: Record<SfxName, string> = {
  whoosh: '휙', swish: '스윽', pop: '팝', ding: '띵', click: '딸깍', tick: '째깍', boom: '두둥', rise: '상승음', reveal: '띠링(순위 발표)',
};

export const FX_TYPES = ['punch', 'shake', 'flash'] as const;
export type FxType = (typeof FX_TYPES)[number];
export const FX_LABELS: Record<FxType, string> = { punch: '순간 확대', shake: '흔들림', flash: '플래시' };

export const LANG_IDS = ['ko', 'en', 'ja', 'es', 'zh'] as const;
export type Lang = (typeof LANG_IDS)[number];
export const LANGS: Array<{ id: Lang; label: string; english: string }> = [
  { id: 'ko', label: '한국어', english: 'Korean' },
  { id: 'en', label: '영어', english: 'English' },
  { id: 'ja', label: '일본어', english: 'Japanese' },
  { id: 'es', label: '스페인어', english: 'Spanish' },
  { id: 'zh', label: '중국어(간체)', english: 'Simplified Chinese' },
];

/** TTS에 넘기기 전에 자막 강조 표기 [ ]를 지운다. */
export const stripEmphasis = (s: string) => s.replace(/\[([^\[\]]+)\]/g, '$1');

/** 화면에 그릴 제목 두 줄. 바로 만들기(참고 스타일)는 2줄째가 강조 제목이라, [ ]가 없으면 줄 전체를 강조로 감싼다. */
export const displayTitle = (t: { title: [string, string]; editingPreset?: string }): [string, string] =>
  t.editingPreset === 'reference-story' && t.title[1].trim() && !t.title[1].includes('[') ? [t.title[0], `[${t.title[1]}]`] : t.title;
