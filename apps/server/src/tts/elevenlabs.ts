import { writeFile } from 'node:fs/promises';
import type { Emotion } from '@cutlab/core';
import { ELEVEN_PREFIX } from '@cutlab/core';
import { audioDurationMs } from '../media/probe';
import type { VoiceProvider } from './types';

const API = 'https://api.elevenlabs.io/v1';

type VoiceSettings = { stability: number; similarity_boost: number; style: number; use_speaker_boost: boolean };
/** ElevenLabs에는 OpenAI 같은 문장형 지시가 없어, 감정을 voice_settings로 옮긴다. 자동이면 목소리 기본값을 쓴다. */
const EMOTION_SETTINGS: Record<Exclude<Emotion, 'auto'>, VoiceSettings> = {
  calm: { stability: 0.7, similarity_boost: 0.75, style: 0, use_speaker_boost: true },
  warm: { stability: 0.55, similarity_boost: 0.75, style: 0.2, use_speaker_boost: true },
  cheerful: { stability: 0.35, similarity_boost: 0.75, style: 0.45, use_speaker_boost: true },
  tense: { stability: 0.4, similarity_boost: 0.75, style: 0.4, use_speaker_boost: true },
  serious: { stability: 0.65, similarity_boost: 0.75, style: 0.1, use_speaker_boost: true },
};

/** 보이스 라이브러리 목소리 id → 올린 사람 id, 이름(내 계정에 추가할 때 쓴다). 목록을 불러올 때 채운다. */
const libraryOwners = new Map<string, string>();
const libraryNames = new Map<string, string>();

export type ElevenDeps = {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
  /** 만든 mp3의 길이(ms). 테스트에서 대체 */
  probe?: (file: string) => Promise<number>;
};

/** 실패 사유를 한국어로. 키 값은 절대 넣지 않는다. */
async function failure(res: Response, what: string): Promise<Error> {
  let detail = '';
  try {
    const j = (await res.json()) as { detail?: { message?: string } | string };
    detail = typeof j.detail === 'string' ? j.detail : j.detail?.message ?? '';
  } catch {
    /* 본문이 JSON이 아니면 상태 코드만 알린다 */
  }
  const hint = res.status === 401 ? ' · ELEVENLABS_API_KEY를 확인해 주세요' : res.status === 429 ? ' · 사용량 한도를 넘었어요' : '';
  return new Error(`ElevenLabs ${what} 실패 (${res.status})${detail ? `: ${detail.slice(0, 160)}` : ''}${hint}`);
}

export function elevenVoice(deps: ElevenDeps): VoiceProvider {
  const f = deps.fetch ?? fetch;
  const probe = deps.probe ?? audioDurationMs;
  return {
    async synthesize(text, { voice, emotion, outFile }) {
      let id = voice.startsWith(ELEVEN_PREFIX) ? voice.slice(ELEVEN_PREFIX.length) : voice;
      const settings = emotion && emotion !== 'auto' ? EMOTION_SETTINGS[emotion] : undefined;
      const speak = () => f(`${API}/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': deps.apiKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: deps.model, ...(settings && { voice_settings: settings }) }),
      });
      let res = await speak();
      // 보이스 라이브러리 목소리는 내 계정에 추가해야 API로 쓸 수 있다. 처음 쓸 때 한 번 추가하고 다시 시도한다.
      const owner = libraryOwners.get(id);
      if (!res.ok && owner && (res.status === 400 || res.status === 404)) {
        const added = await f(`${API}/voices/add/${encodeURIComponent(owner)}/${encodeURIComponent(id)}`, {
          method: 'POST',
          headers: { 'xi-api-key': deps.apiKey, 'content-type': 'application/json' },
          body: JSON.stringify({ new_name: libraryNames.get(id) ?? id }),
        });
        if (!added.ok) throw await failure(added, '성우 추가');
        const j = (await added.json().catch(() => ({}))) as { voice_id?: string };
        if (j.voice_id && /^[A-Za-z0-9]{8,64}$/.test(j.voice_id)) id = j.voice_id;
        res = await speak();
      }
      if (!res.ok) throw await failure(res, '음성 생성');
      await writeFile(outFile, Buffer.from(await res.arrayBuffer()));
      return { durationMs: await probe(outFile) };
    },
  };
}

export type StoryVoice = { id: string; label: string; previewUrl?: string };

const GENDER: Record<string, string> = { male: '남', female: '여', neutral: '중성' };
const AGE: Record<string, string> = { young: '청년', middle_aged: '중년', old: '노년' };
const TONE: Record<string, string> = {
  calm: '차분함', deep: '낮고 묵직', warm: '따뜻함', confident: '자신감', professional: '또렷함', soft: '부드러움', husky: '허스키',
  mature: '성숙함', casual: '편안함', serious: '진지함', crisp: '또렷함', smooth: '매끄러움', expressive: '표현력', gentle: '부드러움',
  energetic: '활기', intense: '긴장감', dramatic: '극적', raspy: '거친 음색', relaxed: '편안함', classy: '세련됨', formal: '격식',
  excited: '신남', chill: '느긋함', cute: '귀여움', modulated: '억양 풍부', upbeat: '경쾌함', meditative: '잔잔함', sassy: '당돌함',
};
/** 드라마·영화 줄거리 낭독에 맞는 용도 태그와 각 몇 명을 보여 줄지(방송용은 덜 쓰여 따로 자리를 둔다) */
const STORY_USE_CASES = [['narrative_story', 12], ['entertainment_tv', 8]] as const;

/**
 * ElevenLabs 보이스 라이브러리에서 한국어로 이야기를 읽어 주는(줄거리 낭독·방송) 목소리를 많이 쓰인 순서로 고른다.
 * 키가 없거나 실패하면 빈 목록.
 */
export async function listStoryVoices(deps: { apiKey?: string; fetch?: typeof fetch }): Promise<StoryVoice[]> {
  if (!deps.apiKey) return [];
  const f = deps.fetch ?? fetch;
  type Shared = { voice_id: string; public_owner_id: string; name: string; language?: string; gender?: string; age?: string; descriptive?: string; preview_url?: string; usage_character_count_1y?: number; free_users_allowed?: boolean };
  const found = new Map<string, Shared>();
  for (const [useCase, take] of STORY_USE_CASES) {
    try {
      const sp = new URLSearchParams({ page_size: '30', language: 'ko', use_cases: useCase, sort: 'usage_character_count_1y' });
      const res = await f(`${API}/shared-voices?${sp}`, { headers: { 'xi-api-key': deps.apiKey } });
      if (!res.ok) continue;
      const j = (await res.json()) as { voices?: Shared[] };
      // 언어 필터가 느슨한 분류가 있어(방송용에 영어·스페인어가 섞임) 한국어만 남긴다.
      const korean = (j.voices ?? [])
        .filter((v) => (v.language ?? 'ko') === 'ko' && /^[A-Za-z0-9]{8,64}$/.test(v.voice_id) && v.public_owner_id && !found.has(v.voice_id))
        .sort((a, b) => (b.usage_character_count_1y ?? 0) - (a.usage_character_count_1y ?? 0))
        .slice(0, take);
      for (const v of korean) found.set(v.voice_id, v);
    } catch {
      /* 다음 용도로 계속 */
    }
  }
  return [...found.values()]
    .sort((a, b) => (b.usage_character_count_1y ?? 0) - (a.usage_character_count_1y ?? 0))
    .map((v) => {
      libraryOwners.set(v.voice_id, v.public_owner_id);
      libraryNames.set(v.voice_id, v.name);
      const tags = [GENDER[v.gender ?? ''], AGE[v.age ?? ''], TONE[v.descriptive ?? ''], v.free_users_allowed === false ? '유료 요금제' : ''].filter(Boolean);
      return {
        id: `${ELEVEN_PREFIX}${v.voice_id}`,
        label: [v.name.trim(), ...tags].join(' · '),
        ...(v.preview_url?.startsWith('https://') && { previewUrl: v.preview_url }),
      };
    });
}

let storyCache: { at: number; voices: StoryVoice[] } | undefined;
/** 10분 동안 기억한다(성우 선택을 열 때마다 부르지 않게). */
export async function cachedStoryVoices(deps: { apiKey?: string; fetch?: typeof fetch }): Promise<StoryVoice[]> {
  if (!deps.apiKey) return [];
  if (storyCache && Date.now() - storyCache.at < 10 * 60_000) return storyCache.voices;
  const voices = await listStoryVoices(deps);
  if (voices.length) storyCache = { at: Date.now(), voices };
  return voices;
}
/** 마지막으로 불러온 목록(네트워크를 쓰지 않는다). AI 추천에서 성우를 고를 때 쓴다. */
export const lastStoryVoices = () => storyCache?.voices ?? [];
/** 테스트용 */
export const resetStoryVoices = () => { storyCache = undefined; libraryOwners.clear(); libraryNames.clear(); };
