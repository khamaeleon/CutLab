import { describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execa } from 'execa';
import { normalizeVoice } from '../src/tts/narrate';
import { measure } from '../src/qa/measure';

describe('normalizeVoice', () => {
  it('raises a quiet narration to the shared loudness target', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cutlab-vl-')), 'v.mp3');
    await execa('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=3', '-af', 'volume=-30dB', file]);
    const before = (await measure(file)).lufs!;
    await normalizeVoice(file);
    const after = (await measure(file)).lufs!;
    expect(after).toBeGreaterThan(before + 10);
    expect(Math.abs(after - -16)).toBeLessThan(2);
  });
  it('keeps the file when it cannot be read as audio', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'cutlab-vl-')), 'bad.mp3');
    await execa('sh', ['-c', `printf x > ${file}`]);
    await expect(normalizeVoice(file)).resolves.toBeUndefined();
  });
});
