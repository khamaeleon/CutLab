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
});
