import type { QuickGuideSection } from './quick';
import type { Segment, Sticker, Timeline } from './timeline';

/** 바로 만들기 영상 종류 */
export type VideoCategory = 'recap' | 'quotes' | 'scenes' | 'fun';
export const VIDEO_CATEGORIES: Array<{ id: VideoCategory; label: string; desc: string; ready: boolean }> = [
  { id: 'recap', label: '줄거리 요약', desc: '훅 → 내레이션 → 본편 순서로 이야기를 따라가요', ready: true },
  { id: 'quotes', label: '정보성(명대사)', desc: '명대사 TOP 5를 순위표와 뜻풀이로 소개해요', ready: true },
  { id: 'scenes', label: '정보성(명장면)', desc: '명장면 TOP 5를 순위표와 설명으로 소개해요', ready: true },
  { id: 'fun', label: '재미 요소', desc: '웃긴 장면을 밈 스티커·한마디와 함께 모아요', ready: true },
];
export const isVideoCategory = (v: unknown): v is VideoCategory => v === 'recap' || v === 'quotes' || v === 'scenes' || v === 'fun';
/** 순위표로 소개하는 영상 종류(명대사·명장면). 같은 구성(포스터 소개 → 순위 소개 → 장면 → 설명)을 쓴다 */
export type RankingKind = 'quotes' | 'scenes';
export const isRanking = (c: unknown): c is RankingKind => c === 'quotes' || c === 'scenes';
/** 제목·안내에 쓰는 이름 */
export const RANKING_NOUN: Record<RankingKind, string> = { quotes: '명대사', scenes: '명장면' };

/** 명대사·명장면 내레이션 속도(배): 순위 영상은 짧고 경쾌하게 */
export const QUOTES_VOICE_SPEED = 1.5;

/** 명대사 모음집 시간 규칙(초) */
export const QUOTES_TIMING = {
  /** 첫 화면: 빈 순위표만 보이는 시간 */
  lead: 0.5,
  /** 소개·순위 소개 음성 뒤 여백 */
  introPad: 0.3,
  /** 순위 소개 음성 뒤 여백(끝 0.4초는 순위표가 확대되며 영상으로 넘어간다) */
  callPad: 0.55,
  /** 순위 소개 최소 길이: 칸 생김(0.3) → 대사 밀려 들어옴(0.8까지) → 읽을 시간 → 확대 퇴장(0.4) */
  callMin: 1.7,
  /** 뜻풀이 음성 앞뒤 여백 */
  pre: 0.1,
  post: 0.15,
  /** 마무리 멘트 뒤 다 찬 순위표가 더 머무는 시간 */
  outroHold: 0.6,
  /** 음성이 아직 없을 때 글자당 예상 길이 */
  perChar: 0.12,
} as const;

/** 첫 순위 소개(AI가 예고 문장을 못 줬을 때) */
export const rankCall = (rank: number) => (rank === 1 ? '대망의 1위!' : `먼저 ${rank}위!`);

/** 뜻풀이 끝에 붙여 다음 순위로 넘기는 말. 순위마다 말투를 바꿔 같은 말이 반복되지 않게 한다 */
export function rankHandoff(rank: number): string {
  if (rank === 1) return '그리고 대망의 1위!';
  return ({ 2: '이제 2위예요!', 3: '다음은 3위!', 4: '자, 4위 갑니다!' } as Record<number, string>)[rank] ?? `다음은 ${rank}위!`;
}

/** call: 첫 순위만 쓰는 「먼저 5위! 무너진 학교에 던진 첫마디예요.」 같은 순위+예고 한 문장 */
export type QuoteInput = { rank: number; src: [number, number]; label: string; explain: string; call?: string };

/**
 * 명대사 구간 초안: 첫 화면(빈 순위표) → 소개 → [순위 소개 → 대사 → 뜻풀이(+순위표)] × N.
 * items는 보여 줄 순서(보통 5위 → 1위). 길이는 음성이 생긴 뒤 layoutQuotes가 맞춘다.
 */
export function quotesSegments(intro: string, items: QuoteInput[], outro?: string): Segment[] {
  const first = items[0]?.src[0] ?? 0;
  const segs: Segment[] = [
    { id: 'lead', type: 'freeze', src: first, dur: QUOTES_TIMING.lead },
    { id: 'intro', type: 'freeze', src: first, dur: 1, narration: intro, caption: 'auto', voiceEmotion: 'cheerful' },
  ];
  items.forEach((q, i) => {
    const n = i + 1;
    const next = items[i + 1];
    // 순위 소개: 첫 순위만 「먼저 5위! …」 예고를 읽고, 다음 순위부터는 앞 뜻풀이 끝에서 이미 말했으니 순위표 애니메이션과 띠링 효과음만
    const call: Segment = i === 0
      ? { id: `c${n}`, type: 'freeze', src: q.src[0] + 0.05, dur: 1, narration: q.call?.trim() || rankCall(q.rank), caption: '', voiceEmotion: 'cheerful' }
      : { id: `c${n}`, type: 'freeze', src: q.src[0] + 0.05, dur: 1 };
    segs.push(
      call,
      { id: `q${n}`, type: 'dialogue', src: q.src, effect: { transition: 'zoom' } },
      // 뜻풀이 끝에 다음 순위 안내를 붙여 끊기지 않게 잇는다
      { id: `f${n}`, type: 'freeze', src: Math.max(q.src[0], q.src[1] - 0.2), dur: 1, narration: next ? `${q.explain} ${rankHandoff(next.rank)}` : q.explain, caption: 'auto', voiceEmotion: 'warm', effect: { punch: 1.06 } },
    );
  });
  // 마무리: 다 찬 순위표를 보여 주며 시청자에게 묻는다(끝나면 채널 엔딩 카드)
  const last = items.at(-1);
  if (outro && last) segs.push({ id: 'outro', type: 'freeze', src: Math.max(last.src[0], last.src[1] - 0.2), dur: 1, narration: outro, caption: 'auto', voiceEmotion: 'cheerful' });
  return segs;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** 포스터 소개가 다음 순위표와 겹치는 시간(초) */
export const POSTER_OVERLAP = 0.35;
const voiceSec = (seg: Segment) =>
  seg.type === 'dialogue' ? 0 : seg.audio ? seg.audio.durationMs / 1000 : (seg.narration?.length ?? 0) * QUOTES_TIMING.perChar;

/**
 * 명대사 모음집 배치: 음성 길이로 멈춤 화면 길이를 정하고, 순위 소개 스티커·순위 배지·순위표 시각을 다시 계산한다.
 * 구간 id 규칙(lead·intro·c{n}·q{n}·f{n})과 t.quotes를 따른다. quotes가 없으면 그대로.
 */
export function layoutQuotes(t: Timeline): Timeline {
  if (!t.quotes) return t;
  const T = QUOTES_TIMING;
  const items = t.quotes.items;
  const segments = t.segments.map((seg): Segment => {
    if (seg.type !== 'freeze') return seg;
    const v = voiceSec(seg);
    if (seg.id === 'intro' || seg.id === 'outro') return { ...seg, dur: r2(v + T.introPad + (seg.id === 'outro' ? T.outroHold : 0)) };
    // 순위 칸이 생길 때 띠링(순위 발표), 대사가 밀려 들어올 때 스윽
    if (/^c\d+$/.test(seg.id)) return { ...seg, dur: r2(Math.max(T.callMin, v + T.callPad)), sfx: [{ name: 'reveal', at: 0 }, { name: 'swish', at: 0.35 }] };
    if (/^f\d+$/.test(seg.id)) { const { sfx: _s, ...rest } = seg; return { ...rest, dur: r2(T.pre + v + T.post) }; }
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
  const shows: NonNullable<Timeline['rankBoard']>['shows'] = [];
  // 작품 소개: 포스터가 있으면 포스터 소개 화면, 없으면 빈 순위표
  const introDur = at.lead && at.intro ? r2(at.lead.dur + at.intro.dur) : 0;
  if (introDur && !t.workPoster) shows.push({ at: 0, dur: introDur, filled: 0 });
  items.forEach((q, i) => {
    const n = i + 1;
    const c = at[`c${n}`];
    const d = at[`q${n}`];
    const f = at[`f${n}`];
    if (!d || !f) return;
    // 순위 소개: 순위표에 그 순위 칸이 생기고 대사가 밀려 들어온 뒤, 그 줄 쪽으로 확대되며 영상으로 넘어간다
    if (c) shows.push({ at: r2(c.start), dur: r2(c.dur), filled: n - 1, focus: q.rank, exit: 'zoom' });
    stickers.push({ text: `${q.rank}위`, kind: 'rank', at: r2(d.start + 0.1), dur: r2(d.dur + f.dur - 0.1), x: 950, y: 720, rotate: 4 });
  });
  if (at.outro) shows.push({ at: r2(at.outro.start), dur: r2(at.outro.dur), filled: items.length, settled: true });
  return {
    ...t,
    // 포스터는 순위표가 나타나는 동안(0.35초) 겹쳐 있다가 사라져, 사이에 영상이 비치지 않게 한다
    ...(t.workPoster && { workPoster: { ...t.workPoster, at: 0, ...(introDur && { dur: r2(introDur + POSTER_OVERLAP) }) } }),
    segments,
    stickers,
    rankBoard: { items: items.map((q) => ({ rank: q.rank, text: q.label })), shows },
  };
}

/** 정보성(명대사) 바로 만들기 화면 오른쪽 규칙 */
export const QUOTES_GUIDE: QuickGuideSection[] = [
  { heading: '출력', items: ['9:16 세로 · 1080×1920 · 30fps', '명대사 5개(TOP 5), 약 1분', `내레이션은 ${QUOTES_VOICE_SPEED}배 빠르기로 경쾌하게`] },
  {
    heading: '구성 순서',
    items: [
      '① 작품 포스터를 띄우고 「우리가 놓쳤을 수도 있는 명대사」처럼 작품을 소개(포스터는 TMDB에서 작품을 고르면)',
      '② 「먼저 5위! …」 예고와 함께 순위표에 5위 칸이 생기고(띠링) 대사가 밀려 들어와요',
      '③ 그 줄 쪽으로 확대되며 대사 장면으로, 끝나면 화면을 멈추고 뜻풀이',
      '④ 뜻풀이 끝에 「자, 4위 갑니다!」처럼 다음 순위를 이어 말하고, 1위까지 반복',
      '⑤ 다 찬 순위표를 보여 주며 「여러분은 몇 위가 제일 와닿으셨나요?」처럼 묻고 마무리',
    ],
  },
  { heading: '화면', items: ['대사 동안 오른쪽 위에 순위 배지', '채널 배지는 처음부터 왼쪽 위(필름 띠 없음)'] },
  { heading: '자막', items: ['대사는 흰색, 소개·뜻풀이는 노란색', '긴 문장은 쉼표에서 먼저 끊어요'] },
];

/** 정보성(명장면) 바로 만들기 화면 오른쪽 규칙 */
export const SCENES_GUIDE: QuickGuideSection[] = [
  { heading: '출력', items: ['9:16 세로 · 1080×1920 · 30fps', '명장면 5개(TOP 5), 약 1분 10초', `내레이션은 ${QUOTES_VOICE_SPEED}배 빠르기로 경쾌하게`] },
  {
    heading: '구성 순서',
    items: [
      '① 작품 포스터를 띄우고 「우리가 놓쳤을 수도 있는 명장면」처럼 작품을 소개(포스터는 TMDB에서 작품을 고르면)',
      '② 「먼저 5위! …」 예고와 함께 순위표에 5위 칸이 생기고(띠링) 장면 이름이 밀려 들어와요',
      '③ 그 줄 쪽으로 확대되며 명장면(5~8초)으로, 끝나면 화면을 멈추고 왜 명장면인지 설명',
      '④ 설명 끝에 「자, 4위 갑니다!」처럼 다음 순위를 이어 말하고, 1위까지 반복',
      '⑤ 다 찬 순위표를 보여 주며 「여러분은 몇 위 장면이 제일 짜릿하셨나요?」처럼 묻고 마무리',
    ],
  },
  { heading: '장면 고르기', items: ['대사와 장면 그림을 함께 보고 액션·반전·감정이 터지는 순간을 골라요', '말하는 도중에는 자르지 않고, 화면 전환에 맞춰 잘라요'] },
  { heading: '화면', items: ['장면 동안 오른쪽 위에 순위 배지', '채널 배지는 처음부터 왼쪽 위(필름 띠 없음)'] },
  { heading: '자막', items: ['대사는 흰색, 소개·설명은 노란색', '긴 문장은 쉼표에서 먼저 끊어요'] },
];

/** 명장면 모음집 AI 지시 */
export const SCENES_PROMPT_RULES = `명장면 모음집 규칙(반드시 지키세요):
1. 원본 대사와 장면 그림([t=초] 뒤의 이미지)을 함께 보고, 작품에서 가장 인상적인 장면 5개(액션, 반전, 감정이 터지는 순간, 작품을 상징하는 장면)를 고릅니다.
   rank 5(5위)부터 1(1위)까지 순서대로 적고, 1위가 가장 강렬한 장면입니다. 대사가 없는 장면도 좋습니다.
2. start·end는 그 장면의 절정 직전 화면 전환 시각부터 절정이 끝나는 시각까지 5~8초입니다(영상 전체가 약 1분이 되도록 짧게). 대사가 있으면 말하는 도중에 자르지 마세요. 서로 겹치면 안 됩니다.
3. label은 순위표에 넣을 장면 이름입니다(16자 이내, 예: 「책상 쾅! 첫 참교육」).
4. explain은 왜 명장면인지 친구에게 말하듯 편한 해요체 구어로 1~2문장, 45자 이내, 쉼표를 한 번 넣으세요.
   예: 「라이터 하나로, 가해자와 입장이 완전히 뒤바뀌어요.」 「~라는 뜻이에요」 같은 딱딱한 설명투는 쓰지 마세요.
   call은 첫 항목(5위)에만 씁니다. 「먼저 5위! 모든 게 시작된 순간이에요.」처럼 순위와 그 장면을 궁금하게 만드는 짧은 예고를 한 문장(30자 이내)으로. 나머지 항목은 빈 문자열.
5. intro는 첫 화면에서 읽는 작품 소개 두세 문장입니다. 시청자에게 말을 거는 활기찬 구어로, 작품 제목을 넣고 「우리가 놓쳤을 수도 있는 명장면」처럼 다시 볼 이유를 준 뒤 「5위부터 같이 볼까요?」처럼 끝냅니다. 60자 이내.
6. outro는 1위까지 다 보여 준 뒤 다 찬 순위표 위에서 읽는 마무리입니다. 「여러분은 몇 위 장면이 제일 짜릿하셨나요? 댓글로 알려 주세요!」처럼 시청자에게 묻는 활기찬 구어 한두 문장, 45자 이내.`;

/** AI에게 명대사를 고르게 하는 지시 */
export const QUOTES_PROMPT_RULES = `명대사 모음집 규칙(반드시 지키세요):
1. 대사 목록에서 작품을 대표하는 명대사 5개를 고르고 rank 5(5위)부터 1(1위)까지 순서대로 적습니다. 1위가 가장 강렬한 대사입니다.
2. 각 대사의 start·end는 대사 목록의 시각을 그대로 씁니다. start는 대사가 시작되기 직전, end는 문장이 끝난 직후입니다.
   한 대사는 3~8초, 한두 줄로 문장이 완결되어야 합니다. 말하는 도중에 자르지 마세요. 서로 겹치면 안 됩니다.
3. label은 순위표에 넣을 대사 요약(16자 이내, 대사 속 표현 그대로).
4. explain은 그 대사의 뜻풀이입니다. 친구에게 말하듯 편한 해요체 구어로 1~2문장, 40자 이내, 쉼표를 한 번 넣으세요.
   예: 「남한테 준 고통, 이제 너도 똑같이 겪어 보라는 거죠.」 「~라는 뜻이에요」 같은 딱딱한 설명투는 쓰지 마세요.
   call은 첫 항목(5위)에만 씁니다. 「먼저 5위! 무너진 학교에 던진 첫마디예요.」처럼 순위와 그 대사를 궁금하게 만드는 짧은 예고를 한 문장(30자 이내)으로. 나머지 항목은 빈 문자열.
5. intro는 첫 화면에서 읽는 작품 소개 두세 문장입니다. 시청자에게 말을 거는 활기찬 구어로, 작품 제목을 넣고 「우리가 놓쳤을 수도 있는 명대사」처럼 다시 볼 이유를 준 뒤 「5위부터 같이 볼까요?」처럼 끝냅니다. 60자 이내.
   예: 「드라마 참교육, 다들 보셨죠? 그런데 우리가 놓쳤을 수도 있는 명대사들이 있어요. 5위부터 같이 볼까요?」
6. outro는 1위까지 다 보여 준 뒤 다 찬 순위표 위에서 읽는 마무리입니다. 「여러분은 몇 위 대사가 제일 와닿으셨나요? 댓글로 알려 주세요!」처럼 시청자에게 묻는 활기찬 구어 한두 문장, 45자 이내.`;
