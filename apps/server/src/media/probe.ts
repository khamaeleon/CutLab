import { execa } from 'execa';

export type ProbeResult = { width: number; height: number; duration: number; fps: number; hasAudio: boolean };

export async function probe(file: string): Promise<ProbeResult> {
  const { stdout } = await execa('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]);
  const j = JSON.parse(stdout);
  const v = j.streams.find((s: any) => s.codec_type === 'video');
  const [n, d] = String(v?.r_frame_rate ?? '0/1').split('/').map(Number);
  return {
    width: v?.width ?? 0,
    height: v?.height ?? 0,
    duration: Number(j.format?.duration ?? v?.duration ?? 0),
    fps: d ? n / d : 0,
    hasAudio: j.streams.some((s: any) => s.codec_type === 'audio'),
  };
}

export async function audioDurationMs(file: string): Promise<number> {
  const { stdout } = await execa('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Math.round(Number(stdout.trim()) * 1000);
}
