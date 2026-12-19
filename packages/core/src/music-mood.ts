/** 배경음악 장르(분위기). 장르마다 곡을 한 번만 만들어 두고 영상마다 골라 쓴다. */
export const MUSIC_MOODS = {
  tense: { label: '긴장', prompt: 'Tense, suspenseful underscore: low pulsing strings and soft percussion, steady mid tempo, a sense of pressure building without big hits.' },
  emotional: { label: '감동·슬픔', prompt: 'Emotional, melancholic underscore: gentle piano with warm strings, slow tempo, heartfelt and restrained.' },
  uplifting: { label: '통쾌·희망', prompt: 'Uplifting, triumphant underscore: driving light percussion with bright strings and piano, confident mid tempo, a satisfying sense of justice.' },
  comic: { label: '코믹', prompt: 'Light comedic underscore: playful pizzicato, woodwinds and soft percussion, bouncy tempo, mischievous but not silly.' },
  mystery: { label: '미스터리', prompt: 'Mysterious underscore: airy pads, sparse piano notes and subtle ticking textures, slow tempo, curious and uneasy.' },
  action: { label: '액션', prompt: 'Action underscore: energetic hybrid percussion and staccato strings, fast steady tempo, intense but kept low enough for dialogue.' },
} as const;

export type MusicMood = keyof typeof MUSIC_MOODS;
export const MUSIC_MOOD_IDS = Object.keys(MUSIC_MOODS) as [MusicMood, ...MusicMood[]];
/** 장르를 못 정했을 때 */
export const DEFAULT_MUSIC_MOOD: MusicMood = 'tense';

export const isMusicMood = (x: unknown): x is MusicMood => typeof x === 'string' && x in MUSIC_MOODS;
