import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execa } from 'execa';
import { QUICK_LAYOUT, QUICK_MUSIC, type Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import { parseAccent } from '../src/capcut/draft';
import * as store from '../src/store';
import { useTempHome } from './helpers';

const ffmpeg = (...args: string[]) => execa('ffmpeg', ['-v', 'error', '-y', ...args]);

async function makeProject(): Promise<string> {
  const home = process.env.CUTLAB_HOME!;
  const src = join(home, 'src.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=1920x1080:rate=30:duration=12', '-f', 'lavfi', '-i', 'sine=duration=12', '-shortest', '-pix_fmt', 'yuv420p', src);
  const p = await store.createProject({ file: src, work: { title: '테스트 작품' }, prompt: '', editingPreset: 'reference-story' });
  const dir = store.projectDir(p.id);
  await mkdir(join(dir, 'audio'), { recursive: true });
  await ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=300:duration=2', join(dir, 'audio', 's2.mp3'));
  await ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=500:duration=5', join(dir, 'music.mp3'));
  await store.saveJson(p.id, 'preprocess.json', { duration: 12, width: 1920, height: 1080, crop: [0, 104, 1920, 872], cuts: [], keyframes: [] });
  await store.saveJson(p.id, 'utterances.json', [{ start: 0.5, end: 2.5, text: '어른이 애들을 무서워하면요' }]);
  const t: Timeline = {
    version: 2, format: 'story-recap', editingPreset: 'reference-story', title: ['어른이 애들을 무서워하면', '[세상은 망한다]'], workTitle: '테스트 작품',
    source: { width: 1920, height: 872, duration: 12, crop: [0, 104, 1920, 872] },
    segments: [
      { id: 's1', type: 'dialogue', src: [0, 3] },
      { id: 's2', type: 'narrate', src: [5, 8], narration: '그곳에 교권보호국이 나타났습니다.', caption: 'auto', audio: { file: 'audio/s2.mp3', durationMs: 2000, textHash: 'x' } },
    ],
    layout: QUICK_LAYOUT, music: { file: 'music.mp3', ...QUICK_MUSIC }, confirmed: false, overrides: [],
  };
  await store.saveTimeline(p.id, t);
  await store.updateProject(p.id, { status: 'draft' });
  return p.id;
}

describe('CapCut 프로젝트로 보내기', () => {
  beforeEach(() => { useTempHome(); });

  it('[강조] 표기를 글자 범위로 바꾼다', () => {
    expect(parseAccent('[세상은 망한다]')).toEqual({ plain: '세상은 망한다', accents: [[0, 7]] });
    expect(parseAccent('가 [나] 다')).toEqual({ plain: '가 나 다', accents: [[2, 3]] });
  });

  it('CapCut 프로젝트 폴더에 영상·자막·제목·내레이션·배경음악 트랙을 만들고 목록에 등록한다', async () => {
    const id = await makeProject();
    const root = mkdtempSync(join(tmpdir(), 'capcut-root-'));
    await writeFile(join(root, 'root_meta_info.json'), JSON.stringify({ all_draft_store: [{ draft_name: '기존' }], draft_ids: 1, root_path: root }));
    let running = true;
    const app = buildApp({ capcut: { root, isRunning: async () => running } });
    try {
      const blocked = await app.inject({ method: 'POST', url: `/api/projects/${id}/capcut-draft` });
      expect(blocked.statusCode).toBe(409);
      running = false;
      const res = await app.inject({ method: 'POST', url: `/api/projects/${id}/capcut-draft` });
      expect(res.statusCode).toBe(200);
      const { name, folder, duration } = res.json();
      expect(name).toMatch(/^CutLab_테스트 작품_/);
      expect(duration).toBe(6);
      for (const f of ['draft_info.json', 'draft_meta_info.json', 'Timelines/project.json', 'timeline_layout.json']) expect(existsSync(join(folder, f))).toBe(true);

      const draft = JSON.parse(await readFile(join(folder, 'draft_info.json'), 'utf8'));
      expect(draft.canvas_config).toMatchObject({ ratio: '9:16', width: 1080, height: 1920 });
      expect(existsSync(join(folder, 'Timelines', draft.id, 'draft_info.json'))).toBe(true);
      const byType = (type: string) => draft.tracks.filter((tr: any) => tr.type === type);
      const video = byType('video')[0];
      expect(video.segments.map((s: any) => s.source_timerange)).toEqual([{ start: 0, duration: 3e6 }, { start: 5e6, duration: 3e6 }]);
      // 1.4배 확대라 좌우가 잘리고(원본 폭의 약 71%만 보임) 위아래 레터박스는 제외된다
      const crop = draft.materials.videos[0].crop;
      expect(crop.upper_left_x).toBeGreaterThan(0.1);
      expect(crop.upper_right_x).toBeLessThan(0.9);
      expect(crop.upper_left_y).toBeCloseTo(104 / 1080, 2);
      expect(draft.materials.videos[0].path.startsWith(folder)).toBe(true);
      expect(draft.materials.canvases[0]).toMatchObject({ type: 'canvas_color', color: '#000000' });
      // 내레이션 구간은 원음을 작게
      expect(video.segments[1].volume).toBeLessThan(0.2);

      const texts = draft.materials.texts.map((m: any) => JSON.parse(m.content));
      const title2 = texts.find((c: any) => c.text === '세상은 망한다');
      expect(title2.styles[0].fill.content.solid.color[2]).toBeLessThan(0.1); // 노랑(파랑 성분 거의 0)
      expect(texts.some((c: any) => c.text.includes('교권보호국이'))).toBe(true);
      expect(texts.some((c: any) => c.text.includes('어른이 애들을'))).toBe(true);

      const audios = byType('audio');
      expect(audios).toHaveLength(2);
      expect(audios[0].segments[0].target_timerange.start).toBe(3e6);
      const music = audios[1].segments;
      expect(music[0].volume).toBe(QUICK_MUSIC.volume);
      expect(music.reduce((n: number, s: any) => n + s.target_timerange.duration, 0)).toBeCloseTo(6e6, -4);

      const list = JSON.parse(await readFile(join(root, 'root_meta_info.json'), 'utf8'));
      expect(list.all_draft_store.map((e: any) => e.draft_name)).toEqual([name, '기존']);
      expect(list.draft_ids).toBe(2);
      expect(existsSync(join(root, 'root_meta_info.json.cutlab-backup'))).toBe(true);
    } finally { await app.close(); }
  });

  it('대본이 없으면 보내지 않는다', async () => {
    const p = await store.createProject({ file: __filename, work: { title: '빈' }, prompt: '' });
    const app = buildApp({ capcut: { root: tmpdir(), isRunning: async () => false } });
    try {
      expect((await app.inject({ method: 'POST', url: `/api/projects/${p.id}/capcut-draft` })).statusCode).toBe(409);
    } finally { await app.close(); }
  });
});
