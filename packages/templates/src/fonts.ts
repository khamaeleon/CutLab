import 'pretendard/dist/web/static/pretendard.css';
import '@fontsource/black-han-sans';
import '@fontsource/do-hyeon';
import '@fontsource/jua';
import '@fontsource/gasoek-one';
import '@fontsource/bagel-fat-one';
import '@fontsource/noto-sans-kr/800.css';
import '@fontsource/gothic-a1/800.css';
import '@fontsource/ibm-plex-sans-kr/700.css';
import '@fontsource/nanum-myeongjo/800.css';
import '@fontsource/gowun-batang/700.css';
import '@fontsource/nanum-pen-script';
import '@fontsource/gaegu/700.css';
import '@fontsource/gamja-flower';
import { fontWeight } from '@cutlab/core';

/** 쓰는 글꼴이 다 받아질 때까지 기다린다(렌더 첫 프레임에 기본 글꼴이 찍히지 않게). 실패해도 넘어간다. */
export function loadFonts(fonts: string[]): Promise<void> {
  const unique = [...new Set(fonts.filter(Boolean))];
  return Promise.all(unique.map((f) => document.fonts.load(`${fontWeight(f)} 64px "${f}"`, '가나다ABC'))).then(() => undefined, () => undefined);
}
