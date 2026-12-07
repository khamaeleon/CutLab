/** 광고 제한(노란 딱지) 위험이 큰 표현. 필요하면 이 목록을 고쳐서 관리한다. */
export const BANNED_WORDS: string[] = [
  '씨발', '시발', '병신', '개새끼', '새끼', '좆', '존나', '썅', '지랄', '염병', '닥쳐',
  '섹스', '야동', '창녀', '걸레', '쥐새끼', '틀딱', '한남', '김치녀', '장애인새끼',
];

/** 가린 욕설: 한글 사이에 X/x/*가 끼어 있는 형태 (예: 쥐X끼, 지X) */
const MASKED = /[가-힣][Xx*＊][가-힣]?/g;

export function findBanned(text: string): string[] {
  const found = BANNED_WORDS.filter((w) => text.includes(w));
  const masked = text.match(MASKED) ?? [];
  return [...new Set([...found, ...masked])];
}
