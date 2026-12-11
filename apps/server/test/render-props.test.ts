import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Timeline } from '@cutlab/core';
import { shortProps } from '../src/render/render';
import { saveSettings } from '../src/settings';
import * as store from '../src/store';
import { useTempHome, work } from './helpers';
import { makeLetterboxClip } from '../../../packages/templates/test/fixtures';

describe('shortProps', () => {
  it('copies used sound effects into the project and passes the channel name', async () => {
    useTempHome();
    await saveSettings({ channelName: '명장면 해부' });
    const p = await store.createProject({ file: makeLetterboxClip(12), prompt: 'x', work });
    const t = {
      version: 2, format: 'story-recap', title: ['a', 'b'], workTitle: 'w',
      source: { width: 1920, height: 770, duration: 12, crop: [0, 155, 1920, 770] },
      segments: [{ id: 's1', type: 'narrate', src: [0, 3], narration: 'x', caption: 'auto', sfx: [{ name: 'pop', at: 1 }] }],
      confirmed: false, overrides: [],
    } as Timeline;
    await store.saveTimeline(p.id, t);
    const props = await shortProps(p.id);
    expect(props.sfxSrcs).toEqual({ pop: 'sfx/pop.wav' });
    expect(existsSync(join(store.projectDir(p.id), 'sfx/pop.wav'))).toBe(true);
    expect(props.channel).toEqual({ name: '명장면 해부' });
  }, 60000);
});
