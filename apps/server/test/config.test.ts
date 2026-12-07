import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadEnvFile, loadConfig } from '../src/config';

describe('loadEnvFile', () => {
  const saved = process.env.OPENAI_API_KEY;
  afterEach(() => {
    process.env.OPENAI_API_KEY = saved;
  });
  it('uses the .env value even when the shell has an empty variable', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'cutlab-env-')), '.env');
    writeFileSync(f, 'OPENAI_API_KEY=sk-from-file\n');
    process.env.OPENAI_API_KEY = '';
    loadEnvFile(f);
    expect(loadConfig().openaiKey).toBe('sk-from-file');
  });
});
