import { writeFile } from 'node:fs/promises';
import { loadConfig } from '../config';
import { audioDurationMs } from '../media/probe';
import { openaiClient } from '../stt/transcribe';
import type { VoiceProvider } from './types';

export function openaiVoice(): VoiceProvider {
  return {
    async synthesize(text, { voice, instructions, outFile }) {
      const res = await openaiClient().audio.speech.create({
        model: loadConfig().ttsModel,
        voice,
        input: text,
        instructions,
        response_format: 'mp3',
      });
      await writeFile(outFile, Buffer.from(await res.arrayBuffer()));
      return { durationMs: await audioDurationMs(outFile) };
    },
  };
}
