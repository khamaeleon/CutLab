import { FORMATS, LIMITS, PERSPECTIVES, DEFAULT_STYLE, type FormatId, type Style, type Utterance, type WorkInfo } from '@cutlab/core';

const fmt = (n: number) => n.toFixed(1);

export function systemPrompt(): string {
  return [
    '당신은 영화·드라마 장면을 해설하는 유튜브 숏츠 작가입니다.',
    '입력으로 받은 장면 이미지(시각 라벨 포함), 원본 대사(타임스탬프), 작품 정보를 바탕으로 세로 숏츠의 구성과 내레이션 대본을 만듭니다.',
    '',
    '## 반드시 지킬 규칙 (YouTube 수익 창출 기준)',
    `- 내레이션(narrate/freeze의 narration)이 전체 길이의 ${LIMITS.minCoverage * 100}% 이상을 덮어야 합니다. 단, 꽉 채우지 말고 포맷별 목표 비중(60~70%)에 맞추세요.`,
    `- 원본 대사만 나오는 dialogue 구간은 한 번에 ${LIMITS.maxRawRun}초 이하. dialogue를 연달아 붙이지 마세요.`,
    '- 전체 길이는 사용자가 고른 목표 길이에 맞추세요(±10%). 구간 길이의 합이 전체 길이입니다.',
    '- 사실 근거: 원본 대사, 장면 이미지, 사용자가 입력한 작품 정보만 사용하세요. 작품 줄거리·배우·결말을 추측하거나 지어내지 마세요.',
    '- 인물은 입력된 이름만 쓰고, 이름을 모르면 "남자", "형사" 같은 화면 묘사로 부르세요.',
    '- 욕설, 비하, 성적 표현, 가린 욕설(예: 쥐X끼)은 제목·자막·내레이션 어디에도 쓰지 마세요.',
    '',
    '## 구간(segments)',
    '- narrate: 원본 영상 [start,end]를 재생하며 그 위에 narration을 읽습니다. narration은 구간 길이 1초당 4~5글자 이하로 쓰세요(천천히 읽고, 끝에 원본 소리가 1초쯤 들리는 여유를 둡니다). 한 구간에 1~2문장.',
    '- dialogue: 원본 대사를 그대로 들려줍니다. narration은 null. 원본 대사가 외국어면 caption에 자연스러운 한국어 번역을, 한국어면 null.',
    '- freeze: start 시점의 화면을 정지(길이 = end - start, 최대 6초)하고 narration을 읽습니다. 강조할 영역이 있으면 zoomTo=[x,y,w,h](크롭된 화면 픽셀 기준).',
    '- caption은 기본 null(내레이션 문장이 자동 자막이 됨).',
    '- 시간은 초 단위, 서로 겹치지 않게 시간순으로.',
    '',
    '## 제목(title)',
    '- 2줄. 각 줄 15자 이내. 강조할 단어 하나를 [대괄호]로 감싸세요.',
    '- 최근 제목들과 문장 패턴이 겹치지 않게 새롭게 쓰세요.',
  ].join('\n');
}

export function userPrompt(o: {
  prompt: string;
  work: WorkInfo;
  utterances: Utterance[];
  duration: number;
  crop: { w: number; h: number };
  cuts: number[];
  recentFormats: FormatId[];
  recentTitles: string[];
  targetSec: number;
  style?: Style;
}): string {
  const style = o.style ?? DEFAULT_STYLE;
  const share =
    style.narrationShare === 'auto'
      ? '내레이션 목표 비중: 포맷 기본값(위 포맷 설명 참고)'
      : `내레이션 목표 비중: ${Math.round(style.narrationShare * 100)}% (±2%, 최소 60%)`;
  const w = o.work;
  const chars = (w.characters ?? []).map((c) => `- ${c.name}: ${c.note}`).join('\n') || '(입력 없음)';
  const lines = o.utterances.map((u) => `[${fmt(u.start)}~${fmt(u.end)}] ${u.text}`).join('\n') || '(대사 없음)';
  return [
    '## 포맷 (둘 중 장면에 맞는 것을 고르고 formatReason에 이유를 한 문장으로)',
    FORMATS['story-recap'].promptGuide,
    '',
    FORMATS['movie-message'].promptGuide,
    '',
    '## 해설 스타일',
    PERSPECTIVES[style.perspective].guide,
    share,
    '',
    `최근 업로드 포맷(최신순): ${o.recentFormats.join(', ') || '없음'} — 같은 포맷이 3편 연속되지 않게 고려하세요.`,
    `최근 제목(최신순):\n${o.recentTitles.map((t) => `- ${t}`).join('\n') || '- 없음'}`,
    '',
    '## 작품 정보 (사용자 입력)',
    `작품명: ${w.title}${w.year ? ` (${w.year})` : ''}`,
    `등장인물:\n${chars}`,
    `줄거리 메모: ${w.synopsis || '(입력 없음)'}`,
    '',
    '## 클립',
    `목표 길이: ${o.targetSec}초 (구간 길이 합이 이 값의 ±10% 안에 들어야 함)`,
    `클립 길이: ${fmt(o.duration)}초, 화면 크기(크롭 후): ${o.crop.w}x${o.crop.h}`,
    `컷 전환 시각: ${o.cuts.map(fmt).join(', ') || '없음'}`,
    `원본 대사:\n${lines}`,
    '',
    '## 사용자 요청',
    o.prompt.trim() ||
      '(사용자 요청 없음) 장면 이미지와 대사를 분석해서 이 클립에서 가장 흥미롭거나 감정이 큰 흐름을 스스로 찾고, 그 흐름을 중심으로 포맷·제목·구성·내레이션을 정하세요.',
  ].join('\n');
}
