import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { brandingSfx } from '@cutlab/templates/src/components/Branding';
import { transitionSfx } from '@cutlab/templates/src/components/Transitions';
import { existsSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SfxName, Utterance } from '@cutlab/core';
import { loadConfig } from '../config';
import { getSettings } from '../settings';
import { ensureSfx, sfxDir } from '../sfx';
import { sfxCues } from '@cutlab/templates/src/fx';
import { buildSubtitles } from '@cutlab/templates/src/fit';
import { renderVideo } from '@cutlab/templates/src/node';
import { toSrt } from '@cutlab/templates/src/srt';
import type { ShortProps } from '@cutlab/templates/src/types';
import * as store from '../store';

const FRAME_IMAGE = join(dirname(fileURLToPath(import.meta.url)), '../../../../packages/templates/assets/frame-message.png');

export async function shortProps(id: string): Promise<ShortProps> {
  const t = (await store.loadTimeline(id))!;
  const utterances = (await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? [];
  const audioSrcs: Record<string, string> = {};
  for (const s of t.segments) if (s.type !== 'dialogue' && s.audio) audioSrcs[s.id] = s.audio.file;
  const dir = store.projectDir(id);
  // 렌더러는 프로젝트 폴더만 볼 수 있으므로 쓰는 효과음·채널 아이콘을 복사해 둔다.
  const sfxSrcs: Partial<Record<SfxName, string>> = {};
  const used = [...new Set([...sfxCues(t), ...brandingSfx(t), ...transitionSfx(t)].map((c) => c.name))];
  if (used.length) {
    await ensureSfx();
    await mkdir(join(dir, 'sfx'), { recursive: true });
    for (const n of used) {
      await copyFile(join(sfxDir(), `${n}.wav`), join(dir, 'sfx', `${n}.wav`));
      sfxSrcs[n] = `sfx/${n}.wav`;
    }
  }
  const settings = await getSettings();
  const icon = await resolveChannelIcon(dir, settings);
  return {
    sfxSrcs,
    channel: { name: settings.channelName, ...(icon && { icon }) },
    timeline: t,
    videoSrc: 'proxy.mp4',
    audioSrcs,
    ...(t.music && existsSync(join(dir, t.music.file)) && { musicSrc: t.music.file }),
    ...(t.workLogo && existsSync(join(dir, t.workLogo.file)) && { workLogoSrc: t.workLogo.file }),
    ...(t.workPoster && existsSync(join(dir, t.workPoster.file)) && { workPosterSrc: t.workPoster.file }),
    ...(t.branding?.logo && existsSync(join(dir, t.branding.logo)) && { channelLogoSrc: t.branding.logo }),
    ...(t.branding?.voice && existsSync(join(dir, t.branding.voice.file)) && { endCardVoiceSrc: t.branding.voice.file }),
    ...(t.branding?.outro && existsSync(join(dir, t.branding.outro)) && { outroSrc: t.branding.outro }),
    ...(t.branding?.introMusic && existsSync(join(dir, t.branding.introMusic.file)) && { introMusicSrc: t.branding.introMusic.file }),
    subtitles: buildSubtitles(t, utterances),
    frameImage: existsSync(join(store.projectDir(id), 'frame-message.png')) ? 'frame-message.png' : undefined,
  };
}

/**
 * 프로젝트 폴더를 publicDir로 삼아 렌더링한다. 결과: <프로젝트>/output.mp4
 * clean이면 자막을 넣지 않은 output-clean.mp4와 subtitles.srt를 만든다(CapCut에서 이어 편집용).
 * 이때 완성 영상은 그대로라 실패해도 상태는 done으로 돌려 둔다.
 */
export async function render(id: string, opts: { clean?: boolean } = {}): Promise<string> {
  const dir = store.projectDir(id);
  const clean = !!opts.clean;
  const output = join(dir, clean ? 'output-clean.mp4' : 'output.mp4');
  await store.updateProject(id, { status: 'rendering', renderProgress: 0, error: undefined });
  try {
    // 새 완성 영상과 어긋나는 예전 CapCut용 파일은 지운다.
    if (!clean) await Promise.all(['output-clean.mp4', 'subtitles.srt'].map((f) => rm(join(dir, f), { force: true })));
    if (existsSync(FRAME_IMAGE)) await copyFile(FRAME_IMAGE, join(dir, 'frame-message.png'));
    const props = await shortProps(id);
    if (clean) await writeFile(join(dir, 'subtitles.srt'), toSrt(props.subtitles));
    let last = 0;
    await renderVideo({
      props: clean ? { ...props, subtitles: [] } : props,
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
    if (clean) {
      await rm(join(dir, 'subtitles.srt'), { force: true });
      await store.updateProject(id, { status: 'done', renderProgress: 100, error: `CapCut용 영상 만들기 실패: ${(e as Error).message}` });
    } else {
      await store.updateProject(id, { status: 'error', error: `렌더링 실패: ${(e as Error).message}` });
    }
    throw e;
  }
}

/** 채널 아이콘을 프로젝트 폴더로 복사한다. 홈 폴더 밖을 가리키면 건너뛴다(경로 탈출 방어). */
export async function resolveChannelIcon(dir: string, settings: { channelIcon?: string }): Promise<string | undefined> {
  if (!settings.channelIcon) return undefined;
  const home = resolve(loadConfig().home);
  const src = resolve(home, settings.channelIcon);
  if (!src.startsWith(home + sep) || !existsSync(src)) return undefined;
  const icon = `channel-icon${extname(src)}`;
  await copyFile(src, join(dir, icon));
  return icon;
}
