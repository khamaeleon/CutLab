import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { ShortProps, ThumbProps } from './types';

const entryPoint = join(dirname(fileURLToPath(import.meta.url)), 'Root.tsx');
const bundles = new Map<string, Promise<string>>();
/** 기본은 Remotion이 크롬 헤드리스를 자동 설치한다. 이미 있는 브라우저를 쓰려면 CUTLAB_BROWSER로 경로를 지정한다. */
const browserExecutable = process.env.CUTLAB_BROWSER || null;

/** publicDir별로 번들을 한 번만 만든다(staticFile 경로 기준 폴더). */
export function getBundle(publicDir: string): Promise<string> {
  let b = bundles.get(publicDir);
  if (!b) {
    // symlink: 번들 이후에 생긴 파일(새 내레이션 음성 등)도 보이게 하고, 큰 원본을 복사하지 않는다.
    b = bundle({ entryPoint, publicDir, symlinkPublicDir: true, webpackOverride: (c) => c });
    b.catch(() => bundles.delete(publicDir));
    bundles.set(publicDir, b);
  }
  return b;
}

async function prepare(props: ShortProps, publicDir: string) {
  const serveUrl = await getBundle(publicDir);
  const inputProps = props as unknown as Record<string, unknown>;
  const composition = await selectComposition({ serveUrl, id: 'Short', inputProps, browserExecutable });
  return { serveUrl, inputProps, composition };
}

export async function renderStillFrame(o: { props: ShortProps; frame: number; output: string; publicDir: string }) {
  const { serveUrl, inputProps, composition } = await prepare(o.props, o.publicDir);
  await renderStill({ serveUrl, composition, inputProps, frame: o.frame, output: o.output, browserExecutable });
}

/** 채널 코너 배지만 투명 PNG(1080x1920 캔버스 그대로)로. channelLogoSrc는 publicDir 기준 경로. */
export async function renderChannelBadge(o: { props: { timeline: ShortProps['timeline']; channelLogoSrc?: string }; output: string; publicDir: string }) {
  const serveUrl = await getBundle(o.publicDir);
  const inputProps = o.props as unknown as Record<string, unknown>;
  const composition = await selectComposition({ serveUrl, id: 'ChannelBadge', inputProps, browserExecutable });
  await renderStill({ serveUrl, composition, inputProps, frame: composition.durationInFrames - 1, output: o.output, imageFormat: 'png', browserExecutable });
}

/** 썸네일 한 장(PNG, 1080x1920). image는 publicDir 기준 경로. */
export async function renderThumbnail(o: { props: ThumbProps; output: string; publicDir: string }) {
  const serveUrl = await getBundle(o.publicDir);
  const inputProps = o.props as unknown as Record<string, unknown>;
  const composition = await selectComposition({ serveUrl, id: 'Thumbnail', inputProps, browserExecutable });
  await renderStill({ serveUrl, composition, inputProps, frame: 0, output: o.output, browserExecutable });
}

export async function renderVideo(o: {
  props: ShortProps;
  output: string;
  publicDir: string;
  onProgress?: (p: number) => void;
}) {
  const { serveUrl, inputProps, composition } = await prepare(o.props, o.publicDir);
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: 'h264',
    crf: 20,
    browserExecutable,
    outputLocation: o.output,
    onProgress: ({ progress }) => o.onProgress?.(progress),
  });
}
