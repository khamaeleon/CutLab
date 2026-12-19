import { beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execa } from 'execa';
import { QUICK_LAYOUT, QUICK_MUSIC, type Timeline } from '@cutlab/core';
import { buildApp } from '../src/app';
import { exportCapcutDraft, parseAccent } from '../src/capcut/draft';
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

  it('작품 로고가 있으면 최하단에 사진 트랙으로 넣고 제목 글자는 넣지 않는다', async () => {
    const id = await makeProject();
    const dir = store.projectDir(id);
    // 500×125(가로세로비 4) 투명 PNG
    await ffmpeg('-f', 'lavfi', '-i', 'color=c=white@0.0:s=500x125,format=rgba', '-frames:v', '1', join(dir, 'work-logo.png'));
    const t = (await store.loadTimeline(id))!;
    await store.saveTimeline(id, { ...t, workLogo: { file: 'work-logo.png', aspect: 4 }, layout: { ...t.layout, showBottom: true } });
    const root = mkdtempSync(join(tmpdir(), 'capcut-root-'));
    await writeFile(join(root, 'root_meta_info.json'), JSON.stringify({ all_draft_store: [], draft_ids: 0, root_path: root }));
    const app = buildApp({ capcut: { root, isRunning: async () => false } });
    try {
      const { folder } = (await app.inject({ method: 'POST', url: `/api/projects/${id}/capcut-draft` })).json();
      const draft = JSON.parse(await readFile(join(folder, 'draft_info.json'), 'utf8'));
      const photo = draft.materials.videos.find((m: any) => m.type === 'photo');
      expect(photo).toMatchObject({ width: 500, height: 125, material_name: 'work-logo.png' });
      expect(photo.path.startsWith(folder)).toBe(true);
      const track = draft.tracks.filter((tr: any) => tr.type === 'video')[1];
      const seg = track.segments[0];
      expect(seg.material_id).toBe(photo.id);
      expect(seg.target_timerange).toEqual({ start: 0, duration: 6e6 });
      // 높이 80×1.3=104px → 폭 416px. 사진은 캔버스 폭(1080)에 맞는 게 배율 1이라 416/1080
      expect(seg.clip.scale.x).toBeCloseTo(104 * 4 / 1080, 3);
      // 중심 y = 1600 + 104/2 → CapCut 좌표 (960 - y) / 960
      expect(seg.clip.transform.y).toBeCloseTo((960 - (1600 + 52)) / 960, 3);
      const texts = draft.materials.texts.map((m: any) => JSON.parse(m.content).text);
      expect(texts).not.toContain('테스트 작품');
    } finally { await app.close(); }
  });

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

  it('채널 배지·오프닝 띠·전환·엔딩 카드와 채널 음악·엔딩 내레이션·효과음도 넣는다', async () => {
    const id = await makeProject();
    const dir = store.projectDir(id);
    for (const [f, sec] of [['channel-intro.mp3', 9], ['channel-outro.mp3', 10], ['audio/endcard.mp3', 2]] as const) {
      await ffmpeg('-f', 'lavfi', '-i', `sine=frequency=700:duration=${sec}`, join(dir, f));
    }
    const t = (await store.loadTimeline(id))!;
    await store.saveTimeline(id, {
      ...t,
      segments: [t.segments[0]!, { ...t.segments[1]!, effect: { transition: 'leak' } } as Timeline['segments'][number]],
      branding: {
        name: '콕! View', intro: true, endCard: true, outro: 'channel-outro.mp3',
        voice: { file: 'audio/endcard.mp3', durationMs: 2000, textHash: 'x' }, introMusic: { file: 'channel-intro.mp3', hitSec: 4 },
      },
    });
    // 대본보다 나중에 만든 완성 영상(본편 6초 + 엔딩 카드 3초)
    await ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=1080x1920:rate=30:duration=9', '-pix_fmt', 'yuv420p', join(dir, 'output.mp4'));
    const root = mkdtempSync(join(tmpdir(), 'capcut-root-'));
    await writeFile(join(root, 'root_meta_info.json'), JSON.stringify({ all_draft_store: [], draft_ids: 0, root_path: root }));
    const badges: string[] = [];
    const res = await exportCapcutDraft(id, {
      root,
      renderBadge: async (o) => { badges.push(o.timeline.branding!.name); await ffmpeg('-f', 'lavfi', '-i', 'color=c=white@0.0:s=1080x1920,format=rgba', '-frames:v', '1', o.output); },
    });
    expect(res.duration).toBe(9);
    expect(res.notes).toEqual([]);
    expect(badges).toEqual(['콕! View']);
    const draft = JSON.parse(await readFile(join(res.folder, 'draft_info.json'), 'utf8'));
    expect(draft.duration).toBe(9e6);
    const videos = draft.tracks.filter((tr: any) => tr.type === 'video');
    // 엔딩 카드는 영상 트랙 맨 뒤(6~9초)
    expect(videos[0].segments.at(-1).target_timerange).toEqual({ start: 6e6, duration: 3e6 });
    // 배지는 오프닝 띠(3~4.25초)가 지나간 뒤부터 본편 끝까지
    const badge = videos.find((tr: any) => tr.segments[0]?.target_timerange.start === 4.05e6);
    expect(badge.segments[0].target_timerange.duration).toBe(1.95e6);
    // 오프닝 띠(3~4.25)와 전환(2.85~3.25)은 겹쳐 한 조각(2.85~4.25)으로 맨 위에
    const baked = videos.at(-1).segments;
    expect(baked.map((sg: any) => sg.target_timerange)).toEqual([{ start: 2.85e6, duration: 1.4e6 }]);
    for (const m of draft.materials.videos.filter((v: any) => v.material_name.startsWith('effect-') || v.material_name === 'end-card.mp4')) expect(existsSync(m.path)).toBe(true);

    const audioStarts = draft.tracks.filter((tr: any) => tr.type === 'audio').map((tr: any) => tr.segments.map((sg: any) => sg.target_timerange.start / 1e6));
    expect(audioStarts).toContainEqual([3]); // 내레이션
    // 배경음악은 채널 오프닝 음악 뒤(3.6초)에 들어와 엔딩 음악 앞(3.5초)에 빠지는데, 이 짧은 영상에선 깔 틈이 없다
    expect(audioStarts.some((a: number[]) => a[0] === 3.6)).toBe(false);
    expect(audioStarts).toContainEqual([0]); // 오프닝 음악(한 방 4초 → 훅 끝 3초라 1초부터 재생)
    expect(audioStarts).toContainEqual([2]); // 엔딩 음악(본편 끝 4초 전)
    expect(audioStarts).toContainEqual([6.3]); // 엔딩 내레이션
    expect(audioStarts.find((a: number[]) => a.length >= 5)).toEqual([2.9, 3, 3.35, 6, 7.15, 7.9, 8.05]); // 효과음: 전환(컷 0.1초 전)·오프닝·엔딩
  });

  it('완성 영상이 대본보다 오래됐으면 움직이는 효과는 빼고 알려 준다', async () => {
    const id = await makeProject();
    const dir = store.projectDir(id);
    await ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=1080x1920:rate=30:duration=9', '-pix_fmt', 'yuv420p', join(dir, 'output.mp4'));
    await new Promise((r) => setTimeout(r, 20));
    const t = (await store.loadTimeline(id))!;
    await store.saveTimeline(id, { ...t, branding: { name: '콕! View', intro: false, endCard: true } });
    const root = mkdtempSync(join(tmpdir(), 'capcut-root-'));
    await writeFile(join(root, 'root_meta_info.json'), JSON.stringify({ all_draft_store: [], draft_ids: 0, root_path: root }));
    const res = await exportCapcutDraft(id, { root });
    expect(res.duration).toBe(6);
    expect(res.notes[0]).toContain('다시 렌더링');
  });

  it('대본이 없으면 보내지 않는다', async () => {
    const p = await store.createProject({ file: __filename, work: { title: '빈' }, prompt: '' });
    const app = buildApp({ capcut: { root: tmpdir(), isRunning: async () => false } });
    try {
      expect((await app.inject({ method: 'POST', url: `/api/projects/${p.id}/capcut-draft` })).statusCode).toBe(409);
    } finally { await app.close(); }
  });
});
