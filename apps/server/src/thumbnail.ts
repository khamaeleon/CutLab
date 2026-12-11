import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execa } from 'execa';
import { toFile } from 'openai';
import { renderThumbnail } from '@cutlab/templates/src/node';
import type { ThumbProps } from '@cutlab/templates/src/types';
import { openaiClient } from './stt/transcribe';
import { getSettings } from './settings';
import * as store from './store';

/** 장면 사진(jpg) → 썸네일용으로 다듬은 그림(png). 비용(달러)을 돌려준다. */
export type ImageEditor = (input: string, output: string) => Promise<{ cost: number }>;
export type ThumbRenderer = (props: ThumbProps, output: string, publicDir: string) => Promise<void>;
export type ThumbDeps = { edit?: ImageEditor; render?: ThumbRenderer };

const IMAGE_MODEL = () => process.env.IMAGE_MODEL || 'gpt-image-1';
/** gpt-image-1 1024x1536 medium 기준 대략값 */
const IMAGE_COST = 0.063;
const EDIT_PROMPT =
  'Turn this movie still into a striking vertical YouTube Shorts thumbnail background. Keep the same people, faces, poses and setting. ' +
  'Boost contrast and cinematic lighting, slightly blur the background. Leave the bottom third darker and empty for a big title. No text, no logos, no watermarks.';

export const openaiImageEditor: ImageEditor = async (input, output) => {
  const res = await openaiClient().images.edit({
    model: IMAGE_MODEL(),
    image: await toFile(await readFile(input), 'frame.jpg', { type: 'image/jpeg' }),
    prompt: EDIT_PROMPT,
    size: '1024x1536',
    quality: 'medium',
  } as any);
  const b64 = res.data?.[0]?.b64_json;
  if (!b64) throw new Error('이미지 생성 결과가 비어 있어요');
  await writeFile(output, Buffer.from(b64, 'base64'));
  return { cost: IMAGE_COST };
};

const defaultRender: ThumbRenderer = (props, output, publicDir) => renderThumbnail({ props, output, publicDir });

/** 썸네일 만들기: 장면 한 장을 뽑고(선택: AI로 다듬기) 2줄 문구를 얹어 thumbnail.png로 저장한다. */
export async function makeThumbnail(
  id: string,
  o: { frameTime?: number; text?: [string, string]; ai?: boolean },
  deps: ThumbDeps = {},
): Promise<{ file: string; cost: number; warning?: string }> {
  const t = await store.loadTimeline(id);
  if (!t) throw new Error('대본이 아직 없어요');
  const dir = store.projectDir(id);
  const dur = t.source.duration;
  const frameTime = Math.min(Math.max(0, o.frameTime ?? t.thumbnail?.frameTime ?? dur / 2), dur);
  const text = o.text ?? t.thumbnail?.text ?? t.title;

  const frame = join(dir, 'thumb-frame.jpg');
  await execa('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.max(0, Math.min(frameTime, dur - 0.05))), '-i', join(dir, 'proxy.mp4'), '-frames:v', '1', '-q:v', '2', frame]);

  let image = 'thumb-frame.jpg';
  let cost = 0;
  let warning: string | undefined;
  if (o.ai) {
    try {
      cost = (await (deps.edit ?? openaiImageEditor)(frame, join(dir, 'thumb-ai.png'))).cost;
      image = 'thumb-ai.png';
      await store.addCost(id, cost);
    } catch (e) {
      warning = `AI 이미지는 만들지 못해서 장면 그대로 썼어요: ${(e as Error).message}`;
    }
  }

  const settings = await getSettings();
  await (deps.render ?? defaultRender)({ image, text, format: t.format, channelName: settings.channelName }, join(dir, 'thumbnail.png'), dir);
  const fresh = (await store.loadTimeline(id))!;
  await store.saveTimeline(id, { ...fresh, thumbnail: { frameTime: Math.round(frameTime * 1000) / 1000, text } });
  return { file: 'thumbnail.png', cost, ...(warning && { warning }) };
}
