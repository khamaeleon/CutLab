import type { Layout } from './layout';
import type { Beat } from './timeline';
import type { MusicMood } from './music-mood';

/**
 * 바로 만들기(참고 스타일) 규칙.
 * 화면 오른쪽 가이드, AI 분석 지시, 렌더 설정이 모두 이 파일을 기준으로 해서 셋이 어긋나지 않게 한다.
 */

/** 목표 길이(초). 원본이 짧으면 원본 길이의 80%까지만 쓴다. */
export const QUICK_TARGET_SEC = 90;

/** 배경음악 기본값: 볼륨 15%, 시작 0.5초 페이드인, 끝 2초 페이드아웃 */
export const QUICK_MUSIC = { volume: 0.15, fadeIn: 0.5, fadeOut: 2 } as const;

const YELLOW = '#ffd900';

/**
 * 화면 구성(1080×1920 기준).
 * - 영상 칸 y=605~1315(높이 710), 영상은 칸 너비에 맞춘 뒤 1.4배(좌우가 조금 잘림)
 * - 제목 두 줄 중심 y≈326·438
 * - 대사 자막은 영상 위 하단(한 줄 1230~1308), 내레이션 자막은 영상 밖 아래(중심 y≈1401), 그 아래 작품 로고·제목(위 1600, 로고 높이 104)
 * - 내레이션 자막은 노랑(subtitleColor), 대사 자막은 흰색(dialogueColor), 제목 [강조]는 노랑
 */
export const QUICK_LAYOUT: Layout = {
  background: '#000000',
  titleColor: '#ffffff',
  accentColor: YELLOW,
  subtitleColor: YELLOW,
  dialogueColor: '#ffffff',
  titleDy: 110,
  subtitleDy: -10,
  /** 대사 자막은 영상 위라 조금 작게, 내레이션 자막은 그대로 */
  subtitleSize: 52,
  narrationSize: 64,
  narrationDy: 132,
  bottomDy: -170,
  videoDy: -15,
  videoHeight: 710,
  videoZoom: 1.4,
  /** 작품 제목·로고(입력했을 때만 보임). 로고 높이는 이 값×1.3 */
  bottomSize: 80,
};

export type QuickGuideSection = { heading: string; items: string[] };

/** 바로 만들기 화면 오른쪽에 보여 주는 적용 규칙 */
export const QUICK_GUIDE: QuickGuideSection[] = [
  {
    heading: '출력',
    items: [
      '9:16 세로 · 1080×1920 · 30fps',
      `약 ${QUICK_TARGET_SEC}초, 좋은 장면이 많으면 최대 3분(원본이 짧으면 원본에 맞춰요)`,
      '말하는 도중에는 자르지 않고, 화면 전환에 맞춰 잘라요',
      '전환 효과는 상황에 맞춰 자동으로',
    ],
  },
  {
    heading: '구성 순서',
    items: [
      '① 훅: 영상의 핵심 메시지가 담긴 대사 장면(5~8초)을 맨 앞에',
      '② 연결 내레이션: 훅 바로 뒤, 대사 없는 장면 위에서 사건과 배경을 소개',
      '③ 본편: 주요 대사 장면을 원본 시간 순서대로',
      '④ 맥락 내레이션: 핵심 인물이 처음 등장하기 직전에 1개',
      '본편은 기(상황)·승(전개)·전(갈등·반전)·결(진실·해소)이 모두 있게, 마지막은 결말 장면',
      '결말 앞에서 원본이 10분 넘게 건너뛰면 사이를 잇는 내레이션 1개',
    ],
  },
  {
    heading: '화면',
    items: ['검은 배경, 원본의 레터박스는 잘라요', '영상은 1.4배로 키워 가운데에(좌우가 조금 잘려요)'],
  },
  {
    heading: '제목',
    items: ['두 줄 고정, 1줄은 흰색 · 2줄은 노란색', '훅 대사의 핵심 문장을 제목으로 써요', '작품 제목을 적으면 맨 아래에 로고(TMDB)'],
  },
  {
    heading: '자막',
    items: [
      '모든 대사에 자막, 내레이션 중 대사도 함께',
      '대사는 흰색으로 영상 위 아래쪽, 내레이션은 노란색으로 영상 밖 아래',
      '음성 인식이 지어낸 문구와 신음 소리는 빼요',
    ],
  },
  {
    heading: '내레이션',
    items: ['2개(연결·맥락), 결말 앞 큰 점프가 있으면 3개, 마무리 내레이션은 없어요', '대사 없는 장면 위에 1.2배 빠르기로'],
  },
  {
    heading: '채널 브랜딩(설정에서 켜면)',
    items: [
      '훅에 채널 오프닝 음악, 훅 뒤에 채널 로고 띠',
      '영상 왼쪽 위 모서리에 채널 뱃지',
      '마지막 장면부터 엔딩 음악, 끝에 3초 좋아요·구독 화면과 부탁 멘트',
    ],
  },
  {
    heading: '배경음악(선택)',
    items: [
      '안 올리면 분위기(긴장·감동·통쾌·코믹·미스터리·액션)에 맞는 곡을 골라요',
      '장르마다 처음 한 번만 만들고(약 $0.5) 다음부터는 그 곡을 써요',
      `볼륨 ${Math.round(QUICK_MUSIC.volume * 100)}%, 시작 ${QUICK_MUSIC.fadeIn}초 페이드인 · 끝 ${QUICK_MUSIC.fadeOut}초 페이드아웃`,
    ],
  },
];

/** AI 분석 지시에 넣는 구성 규칙(가이드와 같은 내용) */
export const QUICK_PROMPT_RULES = `편집 규칙(반드시 지키세요):
1. segments 배열은 출력 순서입니다. 아래 순서로 배치하세요.
   ① 훅: 영상 전체의 핵심 메시지가 담긴 강한 대사 장면 하나(5~8초, dialogue)를 맨 앞에 둡니다. 원본 시간 위치와 상관없이 맨 앞입니다.
   ② 연결 내레이션: 훅 바로 뒤에 대사 없는 장면(7~9초, narrate)을 두고 사건과 배경을 한두 문장으로 소개합니다.
   ③ 본편: 주요 대사 장면들을 원본 시간 순서대로 이어 붙입니다. 각 대사 장면은 3~10초로 대사가 끝나는 지점까지 포함합니다.
      본편은 기승전결이 모두 있어야 합니다. 대사 장면마다 beat에 역할을 적으세요(훅은 hook).
      - setup(기): 배경·상황·문제 제시  - rise(승): 핵심 인물 등장과 사건 전개
      - turn(전): 갈등이 가장 커지는 대립·반전  - resolve(결): 진실이 드러나거나 응징·해소되는 결말
      setup·rise·turn·resolve가 각각 한 장면 이상, 이 순서대로 나와야 하고, 마지막 대사 장면은 resolve(원본 후반부의 결말)여야 합니다.
   ④ 맥락 내레이션: 핵심 인물이 처음 등장하기 직전에 대사 없는 장면(5~7초, narrate) 하나를 둡니다.
   ⑤ 결말로 넘어가기 직전 원본이 10분 넘게 건너뛰면, 그 사이 대사 없는 장면(5~7초, narrate)에 무슨 일이 있었는지 한 문장으로 잇는 내레이션을 둡니다.
   ⑥ 마지막은 여운이 남는 결말 대사 장면으로 끝냅니다. 마무리 내레이션은 넣지 마세요(끝에 채널 엔딩 카드가 따로 붙습니다).
2. 내레이션은 연결·맥락 2개(⑤가 필요하면 3개)입니다. narrate 구간에는 대사가 없는 원본 시간을 고르고, beat에는 그 내레이션이 여는 역할을 적으세요.
3. 훅으로 쓴 원본 시간 범위는 본편에서 다시 쓰지 마세요. 모든 구간의 원본 시간 범위는 서로 겹치면 안 됩니다.
4. 전체 길이는 목표 길이에 맞추세요.
5. title은 두 줄입니다. 1줄은 훅 대사의 앞부분, 2줄은 핵심 결론이며 2줄 전체를 [대괄호]로 감싸 강조하세요. 각 15자 이내.
6. 전환 효과, 확대, 흔들림, 효과음은 쓰지 마세요(zoomTo·fx·sfx는 null).
7. 대사 장면은 말하는 도중에 시작하거나 끝내지 마세요. start는 첫 대사가 시작되기 직전, end는 마지막 대사가 끝난 직후입니다.
   마침표·물음표 없이 끝나는 대사 줄(예: 「반성은 머리로 하는」)은 바로 다음 줄과 한 문장이니, 문장이 끝나는 줄까지 포함하세요.
   길이를 줄이려고 문장 가운데를 자르지 말고, 줄여야 하면 장면을 통째로 빼세요.
8. 장면 경계는 화면 전환 시각에 맞추세요. start·end 바로 앞뒤 0.5초 안에 화면 전환이 있으면 그 시각을 start·end로 써서, 다른 화면이 잠깐 비쳤다 넘어가지 않게 하세요.
   단 대사가 잘리게 되면 대사를 지키는 쪽을 고르세요(7번이 우선).`;

export type QuickPlanSegment =
  | { type: 'dialogue'; src: [number, number]; beat?: Beat }
  | { type: 'narrate'; src: [number, number]; narration: string; voiceFile?: string; beat?: Beat };

/** 저장된 편집표: 같은 원본(길이로 확인)을 올리면 AI 대신 이 구성을 그대로 쓴다. */
export type QuickPlan = {
  id: string;
  label: string;
  /** 원본 길이(초)와 허용 오차 */
  duration: number;
  tolerance: number;
  title: [string, string];
  /** 음성 인식 결과의 표기 교정(앞 → 뒤) */
  textFixes: Array<[string, string]>;
  /** 엔딩 카드 내레이션(END_CARD_NARRATION)을 내레이션과 같은 목소리로 미리 녹음한 파일(assets/quick/) */
  endCardVoiceFile?: string;
  /** 자동 배경음악 장르 */
  musicMood?: MusicMood;
  segments: QuickPlanSegment[];
};

/** 「교권보호국」 제1화(49:19.7) 하이라이트 90초판. 내레이션 음성은 서버 assets/quick/에 있다. */
export const QUICK_PLANS: QuickPlan[] = [
  {
    id: 'ep1-highlight',
    label: '교권보호국 제1화 하이라이트',
    duration: 2959.67,
    tolerance: 1,
    title: ['어른이 애들을 무서워하면', '[세상은 망한다]'],
    endCardVoiceFile: 'ep1-endcard.mp3',
    musicMood: 'tense',
    textFixes: [['대세 나한테', '대석이 나한테'], ['태석', '대석'], ['전타', '전따'], ['교육권 보호국', '교권보호국'], ['교육권보호국', '교권보호국'], ['감독권 나화진', '감독관 나화진'], ['나와진', '나화진'], ['나회진', '나화진'], ['교권 보호국', '교권보호국'], ['교권보호구', '교권보호국'], ['목머로', '몸으로']],
    segments: [
      { type: 'dialogue', src: [807.8, 815.0], beat: 'hook' },
      { type: 'narrate', src: [337.5, 345.9], narration: '학생이 세상을 떠나도 조용했던 학교. 그곳에 교권보호국이 나타났습니다.', voiceFile: 'ep1-n6.mp3', beat: 'setup' },
      { type: 'dialogue', src: [17.5, 27.7], beat: 'setup' },
      { type: 'narrate', src: [571.5, 577.5], narration: '그리고 그날, 한 남자가 이 학교에 발령을 받습니다.', voiceFile: 'ep1-n2.mp3', beat: 'rise' },
      { type: 'dialogue', src: [577.5, 582.0], beat: 'rise' },
      { type: 'dialogue', src: [665.9, 673.3], beat: 'rise' },
      // 한 번에 이어지는 말: 「쉽게 설명드리면 … 때려서라도 가르칩니다 / 자 그럼 대한민국 교권보호국은 … 참교육하겠습니다」
      { type: 'dialogue', src: [711.4, 732.3], beat: 'rise' },
      // 선생님이 반 학생들을 혼내는 장면(「친구 하나가 죽어 나가도 … 훌륭하다 / 반성은 머리로 하는 거 아니야 몸으로 하는 거야 / 다 같이 엎드려 뻗쳐 볼까?」, 장면만 받아 적어 확인)
      { type: 'dialogue', src: [937.8, 958.0], beat: 'turn' },
      { type: 'dialogue', src: [1007.9, 1011.5], beat: 'turn' },
      { type: 'dialogue', src: [1036.8, 1042.0], beat: 'turn' },
      { type: 'dialogue', src: [1316.6, 1322.9], beat: 'turn' },
      // 결말 앞 22분 점프를 잇는 내레이션(라이터 → 복도에 번지는 불길)
      { type: 'narrate', src: [2514.0, 2521.0], narration: '기름이 뿌려진 복도에 불길이 번지고, 가해자는 공포에 휩싸입니다.', voiceFile: 'ep1-n7.mp3', beat: 'resolve' },
      // 「대석이한테 왜 그렇게까지 했는데?」 … (침묵) … 「대석이도 죽는 게 무서웠어. 너만큼.」
      { type: 'dialogue', src: [2587.0, 2610.6], beat: 'resolve' },
      { type: 'dialogue', src: [2745.2, 2750.0], beat: 'resolve' },
    ],
  },
];

/** 원본 길이로 저장된 편집표를 찾는다. */
export function findQuickPlan(duration: number): QuickPlan | undefined {
  return QUICK_PLANS.find((p) => Math.abs(p.duration - duration) <= p.tolerance);
}

/** 음성 인식 결과에 표기 교정을 적용한다. */
export function applyTextFixes(text: string, fixes: QuickPlan['textFixes']): string {
  return fixes.reduce((s, [from, to]) => s.split(from).join(to), text);
}
