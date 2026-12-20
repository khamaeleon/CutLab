import type { QuickGuideSection } from './quick';
import type { Segment, Sticker, Timeline } from './timeline';
import { POSTER_OVERLAP, QUOTES_VOICE_SPEED } from './quotes';

/**
 * 재미 요소(웃긴 장면 모음): 포스터 소개 → [장면(펀치라인에 확대·밈 스티커·팝) → 짧은 한마디] × N → 시청자 질문.
 * punch: 장면 시작부터 웃음이 터지는 때(초). sticker: 그때 띄울 밈 글자(8자 이내). quip: 장면 뒤에 AI 음성이 던지는 한마디(없어도 됨)
 */
export type FunInput = { src: [number, number]; label: string; punch: number; sticker: string; quip?: string };

/** 재미 요소 시간 규칙(초) */
export const FUN_TIMING = {
  lead: 0.5,
  introPad: 0.3,
  /** 한마디 음성 뒤 여백 */
  quipPad: 0.25,
  /** 밈 스티커가 떠 있는 시간 */
  sticker: 1.6,
  outroHold: 0.6,
  perChar: 0.12,
} as const;

/** 재미 요소 내레이션 속도(배): 순위 영상처럼 경쾌하게 */
export const FUN_VOICE_SPEED = QUOTES_VOICE_SPEED;

export function funSegments(intro: string, items: FunInput[], outro?: string): Segment[] {
  const first = items[0]?.src[0] ?? 0;
  const segs: Segment[] = [
    { id: 'lead', type: 'freeze', src: first, dur: FUN_TIMING.lead },
    { id: 'intro', type: 'freeze', src: first, dur: 1, narration: intro, caption: 'auto', voiceEmotion: 'cheerful' },
  ];
  items.forEach((it, i) => {
    const n = i + 1;
    const at = Math.max(0, Math.min(it.punch, it.src[1] - it.src[0] - 0.3));
    // 장면: 펀치라인에서 순간 확대 + 팝. 장면이 바뀔 때마다 플래시·빛 번짐을 번갈아
    segs.push({ id: `k${n}`, type: 'dialogue', src: it.src, effect: { transition: n % 2 ? 'flash' : 'leak' }, fx: [{ type: 'punch', at }], sfx: [{ name: 'pop', at }] });
    // 마지막 장면 뒤에는 한마디 없이 바로 마무리 질문
    if (it.quip?.trim() && i < items.length - 1) {
      segs.push({ id: `j${n}`, type: 'freeze', src: Math.max(it.src[0], it.src[1] - 0.2), dur: 1, narration: it.quip.trim(), caption: 'auto', voiceEmotion: 'cheerful' });
    }
  });
  const last = items.at(-1);
  if (outro && last) segs.push({ id: 'outro', type: 'freeze', src: Math.max(last.src[0], last.src[1] - 0.2), dur: 1, narration: outro, caption: 'auto', voiceEmotion: 'cheerful' });
  return segs;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const voiceSec = (seg: Segment) =>
  seg.type === 'dialogue' ? 0 : seg.audio ? seg.audio.durationMs / 1000 : (seg.narration?.length ?? 0) * FUN_TIMING.perChar;
/** 「ㅋㅋㅋ」·「!」로 끝나는 짧은 말은 만화 폭발, 나머지는 빨간 라벨 */
const stickerKind = (text: string): Sticker['kind'] => (/[!ㅋ]$/.test(text) && text.length <= 5 ? 'burst' : 'tag');

/** 재미 요소 배치: 음성 길이로 멈춤 화면 길이를 맞추고, 펀치라인 시각에 밈 스티커를 띄운다. t.fun이 없으면 그대로 */
export function layoutFun(t: Timeline): Timeline {
  if (!t.fun) return t;
  const T = FUN_TIMING;
  const segments = t.segments.map((seg): Segment => {
    if (seg.type !== 'freeze') return seg;
    const v = voiceSec(seg);
    if (seg.id === 'intro') return { ...seg, dur: r2(v + T.introPad) };
    if (seg.id === 'outro') return { ...seg, dur: r2(v + T.introPad + T.outroHold) };
    if (/^j\d+$/.test(seg.id)) return { ...seg, dur: r2(v + T.quipPad) };
    return seg;
  });
  const at: Record<string, { start: number; dur: number }> = {};
  let cursor = 0;
  for (const seg of segments) {
    const dur = seg.type === 'freeze' ? seg.dur : (seg.src[1] - seg.src[0]) / (seg.effect?.speed ?? 1);
    at[seg.id] = { start: cursor, dur };
    cursor += dur;
  }
  const stickers: Sticker[] = [];
  t.fun.items.forEach((it, i) => {
    const k = at[`k${i + 1}`];
    if (!k || !it.sticker.trim()) return;
    const p = Math.max(0, Math.min(it.punch, k.dur - 0.3));
    const text = it.sticker.trim().slice(0, 8);
    stickers.push({ text, kind: stickerKind(text), at: r2(k.start + p), dur: r2(Math.min(T.sticker, k.dur - p)), x: i % 2 ? 330 : 760, y: 820, rotate: i % 2 ? -8 : 8 });
  });
  const introDur = at.lead && at.intro ? r2(at.lead.dur + at.intro.dur) : 0;
  return {
    ...t,
    ...(t.workPoster && { workPoster: { ...t.workPoster, at: 0, ...(introDur && { dur: r2(introDur + POSTER_OVERLAP) }) } }),
    segments,
    stickers,
  };
}

/** 재미 요소 바로 만들기 화면 오른쪽 규칙 */
export const FUN_GUIDE: QuickGuideSection[] = [
  { heading: '출력', items: ['9:16 세로 · 1080×1920 · 30fps', '웃긴 장면 5~6개, 약 1분 10초', `내레이션은 ${FUN_VOICE_SPEED}배 빠르기로 경쾌하게`] },
  {
    heading: '구성 순서',
    items: [
      '① 작품 포스터를 띄우고 「진지한 줄만 알았죠? 의외로 빵 터지는 장면들」처럼 소개',
      '② 원본 시간 순서대로 웃긴 장면(4~10초)을 이어 붙여요',
      '③ 웃음이 터지는 순간에 화면이 톡 확대되고 밈 스티커(킹받네·팩폭·ㅋㅋㅋ)와 팝 효과음',
      '④ 장면 사이에 AI 음성이 짧은 한마디로 받아쳐요',
      '⑤ 「여러분은 어떤 장면이 제일 웃겼나요?」처럼 묻고 마무리',
    ],
  },
  { heading: '장면 고르기', items: ['의외의 반응, 능청스러운 받아치기, 팩폭, 어색한 침묵, 몸개그', '심한 욕설이 중심인 장면은 빼요(수익화)', '말하는 도중에는 자르지 않고, 화면 전환에 맞춰 잘라요'] },
  { heading: '자막', items: ['대사는 흰색, 소개·한마디는 노란색'] },
];

/** 재미 요소 AI 지시 */
export const FUN_PROMPT_RULES = `웃긴 장면 모음 규칙(반드시 지키세요):
1. 원본 대사와 장면 그림([t=초] 뒤의 이미지)을 함께 보고, 시청자가 웃거나 재미있어할 장면 5~6개를 고릅니다.
   의외의 반응, 능청스러운 받아치기, 팩폭, 어색한 침묵, 몸개그, 진지한 상황 속 엉뚱한 한마디 같은 장면입니다.
   심한 욕설이 중심인 장면, 폭력·괴롭힘 자체를 웃음거리로 만드는 장면은 고르지 마세요.
2. items는 원본 시간 순서대로 적습니다. start·end는 4~10초, 웃음이 터지는 대사·동작이 끝나는 지점까지 포함하고 말하는 도중에 자르지 마세요. 서로 겹치면 안 됩니다.
3. punch는 장면 시작(start)부터 웃음이 터지는 순간까지의 초입니다.
4. sticker는 그 순간 화면에 띄울 밈 글자입니다(8자 이내, 예: 「킹받네」 「팩폭」 「ㅋㅋㅋ」 「장식용 아님」 「현실 조언」).
5. label은 장면 이름(16자 이내). quip은 그 장면 뒤에 진행자가 받아치는 한마디입니다. 친구에게 말하듯 편한 해요체 구어 한 문장, 25자 이내. 마지막 장면은 빈 문자열.
6. intro는 첫 화면에서 읽는 소개 두 문장입니다. 「드라마 ○○, 진지한 줄만 알았죠? 의외로 빵 터지는 장면들, 모아 봤어요!」처럼 활기찬 구어, 50자 이내.
7. outro는 마무리입니다. 「여러분은 어떤 장면이 제일 웃겼나요? 댓글로 알려 주세요!」처럼 묻는 활기찬 구어, 40자 이내.`;
