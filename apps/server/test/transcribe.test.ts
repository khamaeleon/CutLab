import { beforeEach, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as store from '../src/store';
import { transcribe } from '../src/stt/transcribe';
import { useTempHome, work } from './helpers';

const fakeClient = (segments: Array<{ start: number; end: number; text: string }>, language = 'korean') => ({
  audio: {
    transcriptions: {
      create: async () => ({ text: segments.map((s) => s.text).join(' '), language, duration: 60, segments }),
    },
  },
});

describe('transcribe', () => {
  let id = '';
  beforeEach(async () => {
    useTempHome();
    const src = join(tmpdir(), 'c.mov');
    writeFileSync(src, 'x');
    id = (await store.createProject({ file: src, prompt: 'x', work })).id;
    writeFileSync(join(store.projectDir(id), 'audio.mp3'), 'x');
  });

  it('returns trimmed utterances and saves them', async () => {
    const u = await transcribe(id, { client: fakeClient([{ start: 1, end: 2.5, text: ' 비밀번호는 ' }]) });
    expect(u).toEqual([{ start: 1, end: 2.5, text: '비밀번호는', lang: 'korean' }]);
    expect(await store.loadJson(id, 'utterances.json')).toEqual(u);
  });

  it('accepts an empty transcript', async () => {
    expect(await transcribe(id, { client: fakeClient([]) })).toEqual([]);
  });

  it('records cost by audio minutes', async () => {
    await transcribe(id, { client: fakeClient([]) });
    expect((await store.getProject(id)).costUsd).toBeCloseTo(0.006);
  });

  it('지어낸 인식 결과는 빼고, 그 구간만 다시 받아 적어 실제 대사를 살린다', async () => {
    const { execa } = await import('execa');
    await execa('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=20', join(store.projectDir(id), 'audio.mp3')]);
    const calls: unknown[] = [];
    const client = { audio: { transcriptions: { create: async (args: unknown) => {
      calls.push(args);
      return calls.length === 1
        ? { language: 'korean', duration: 20, segments: [{ start: 1, end: 3, text: '당신 뭐야?' }, { start: 10, end: 15, text: '⠁무언의 모습을 갈라 비추기⠁' }] }
        : { language: 'korean', duration: 5, segments: [{ start: 0.5, end: 4, text: '때려서라도 가르칩니다' }] };
    } } } };
    const u = await transcribe(id, { client });
    expect(u.map((x) => x.text)).toEqual(['당신 뭐야?', '때려서라도 가르칩니다']);
    expect(u[1].start).toBeCloseTo(9.7 + 0.5, 5);
    expect(calls).toHaveLength(2);
    expect((calls[1] as { language?: string }).language).toBe('ko');
  });

  it('고른 장면만 정확히 잘라 다시 받아 적고, 그 장면 안만 바꾼다(옆 장면·장면 밖은 그대로)', async () => {
    const { execa } = await import('execa');
    const { refineClips } = await import('../src/stt/transcribe');
    await execa('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=60', join(store.projectDir(id), 'audio.mp3')]);
    // 긴 파일 인식: 「반성들 하는 표정이네?」가 6초 앞당겨져 있고, 장면 경계에 걸친 대사·장면 밖 대사도 있다
    await store.saveJson(id, 'utterances.json', [
      { start: 5, end: 7, text: '장면 밖 대사' },
      { start: 18, end: 21, text: '경계에 걸친 대사' },
      { start: 22, end: 24, text: '반성들 하는 표정이네?' },
      { start: 33, end: 35, text: '옆 장면 대사' },
    ]);
    const calls: Array<{ language?: string }> = [];
    const client = { audio: { transcriptions: { create: async (args: { language?: string }) => {
      calls.push(args);
      // 잘라 낸 구간(19.7~30.3초) 기준 시각
      return { language: 'korean', duration: 10.6, segments: [
        { start: 2.3, end: 3.8, text: '내 편안함까지, 진짜 훌륭하다.' },
        { start: 7.1, end: 8.3, text: '반성들 하는 표정이네?' },
        { start: 8.5, end: 10.5, text: '자막제작 by UpTitle http://www.uptitle.co.kr' },
      ] };
    } } } };
    const lines = await refineClips(id, [[20, 30]], { client, duration: 60 });
    expect(lines.map((u) => `${u.start}~${u.end}:${u.text}`)).toEqual([
      '5~7:장면 밖 대사', '18~20:경계에 걸친 대사', '22~23.5:내 편안함까지, 진짜 훌륭하다.', '26.8~28:반성들 하는 표정이네?', '33~35:옆 장면 대사',
    ]);
    expect(calls[0].language).toBe('ko');
    expect(await store.loadJson(id, 'utterances.json')).toEqual(lines);
  });

  it('다시 받아 적은 게 지어낸 문구뿐이면 그 장면은 예전 대사 그대로 둔다', async () => {
    const { execa } = await import('execa');
    const { refineClips } = await import('../src/stt/transcribe');
    await execa('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=30', join(store.projectDir(id), 'audio.mp3')]);
    await store.saveJson(id, 'utterances.json', [{ start: 11, end: 13, text: '원래 대사' }]);
    const client = { audio: { transcriptions: { create: async () => ({ language: 'korean', duration: 5, segments: [{ start: 0, end: 5, text: '시청해 주셔서 감사합니다' }] }) } } };
    const lines = await refineClips(id, [[10, 15]], { client, duration: 30 });
    expect(lines.map((u) => u.text)).toEqual(['원래 대사']);
  });
});
