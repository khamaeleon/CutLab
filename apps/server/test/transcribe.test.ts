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
});
