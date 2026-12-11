import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execa } from 'execa';
import type { Cue } from '@cutlab/templates/src/fit';
import { askIssues, type ResponsesClient } from './model';

export const MAX_FRAMES = 21;

/** 완성 영상에서 최대 21장을 뽑아 화면 문제(자막 가림·잘림·빈 화면 등)를 AI에게 묻는다. */
export async function visualCheck(id: string, file: string, duration: number, subtitles: Cue[], client: ResponsesClient) {
  const dir = await mkdtemp(join(tmpdir(), 'cutlab-qa-'));
  try {
    const step = Math.max(duration / (MAX_FRAMES - 1), 1);
    await execa('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=1/${step.toFixed(3)},scale=360:-2`, '-frames:v', String(MAX_FRAMES), '-q:v', '5', join(dir, 'f%03d.jpg')]);
    const files = (await readdir(dir)).filter((f) => f.endsWith('.jpg')).sort().slice(0, MAX_FRAMES);
    const content: any[] = [
      {
        type: 'input_text',
        text: [
          '세로 숏츠 완성본에서 뽑은 장면들입니다. 업로드 전에 고쳐야 할 화면 문제만 짧게 알려 주세요.',
          '볼 것: 자막·제목이 잘리거나 겹침, 자막이 얼굴을 가림, 화면이 비거나 깨짐, 다른 채널 로고·워터마크, 부적절한 장면.',
          '문제가 없으면 빈 배열. at은 영상 기준 초.',
          `자막(초): ${subtitles.map((c) => `[${c.start.toFixed(1)}] ${c.text}`).join(' / ') || '없음'}`,
        ].join('\n'),
      },
    ];
    for (const [i, f] of files.entries()) {
      content.push({ type: 'input_text', text: `[t=${(i * step).toFixed(1)}s]` });
      content.push({ type: 'input_image', image_url: `data:image/jpeg;base64,${(await readFile(join(dir, f))).toString('base64')}`, detail: 'low' });
    }
    return await askIssues<{ at: number; message: string }>(
      id, client, [{ role: 'user', content }],
      { type: 'object', additionalProperties: false, required: ['at', 'message'], properties: { at: { type: 'number' }, message: { type: 'string' } } },
      'qa_visual',
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
