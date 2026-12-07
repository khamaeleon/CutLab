import { copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Utterance } from '@cutlab/core';
import { buildSubtitles } from '@cutlab/templates/src/fit';
import { renderVideo } from '@cutlab/templates/src/node';
import type { ShortProps } from '@cutlab/templates/src/types';
import * as store from '../store';

const FRAME_IMAGE = join(dirname(fileURLToPath(import.meta.url)), '../../../../packages/templates/assets/frame-message.png');

export async function shortProps(id: string): Promise<ShortProps> {
  const t = (await store.loadTimeline(id))!;
  const utterances = (await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? [];
  const audioSrcs: Record<string, string> = {};
  for (const s of t.segments) if (s.type !== 'dialogue' && s.audio) audioSrcs[s.id] = s.audio.file;
  return {
    timeline: t,
    videoSrc: 'proxy.mp4',
    audioSrcs,
    subtitles: buildSubtitles(t, utterances),
    frameImage: existsSync(join(store.projectDir(id), 'frame-message.png')) ? 'frame-message.png' : undefined,
  };
}

/** 프로젝트 폴더를 publicDir로 삼아 렌더링한다. 결과: <프로젝트>/output.mp4 */
export async function render(id: string): Promise<string> {
  const dir = store.projectDir(id);
  const output = join(dir, 'output.mp4');
  await store.updateProject(id, { status: 'rendering', renderProgress: 0, error: undefined });
  try {
    if (existsSync(FRAME_IMAGE)) await copyFile(FRAME_IMAGE, join(dir, 'frame-message.png'));
    let last = 0;
    await renderVideo({
      props: await shortProps(id),
      output,
      publicDir: dir,
      onProgress: (p) => {
        if (p - last >= 0.05 || p === 1) {
          last = p;
          void store.updateProject(id, { renderProgress: Math.round(p * 100) });
        }
      },
    });
    await store.updateProject(id, { status: 'done', renderProgress: 100 });
    return output;
  } catch (e) {
    await store.updateProject(id, { status: 'error', error: `렌더링 실패: ${(e as Error).message}` });
    throw e;
  }
}
