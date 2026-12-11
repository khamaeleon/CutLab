import { execa } from 'execa';

export type Measure = {
  /** [시작, 끝] 초 */
  black: Array<[number, number]>;
  silence: Array<[number, number]>;
  lufs: number | null;
  truePeak: number | null;
};

const num = (s: string | undefined) => (s === undefined ? NaN : Number(s));

/** ffmpeg 한 번으로 검은 화면(0.5초 이상)·무음(2초 이상)·라우드니스를 잰다. */
export async function measure(file: string): Promise<Measure> {
  const { stderr } = await execa('ffmpeg', [
    '-hide_banner', '-nostats', '-i', file,
    '-vf', 'blackdetect=d=0.5:pic_th=0.98',
    '-af', 'silencedetect=noise=-50dB:d=2,loudnorm=print_format=json',
    '-f', 'null', '-',
  ]);
  const black: Array<[number, number]> = [];
  for (const m of stderr.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g)) black.push([num(m[1]), num(m[2])]);
  const silence: Array<[number, number]> = [];
  let open: number | null = null;
  for (const line of stderr.split('\n')) {
    const s = line.match(/silence_start:\s*(-?[\d.]+)/);
    if (s) open = Math.max(0, num(s[1]));
    const e = line.match(/silence_end:\s*([\d.]+)/);
    if (e && open !== null) {
      silence.push([open, num(e[1])]);
      open = null;
    }
  }
  if (open !== null) {
    const d = stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
    const end = d ? num(d[1]) * 3600 + num(d[2]) * 60 + num(d[3]) : open;
    if (end - open >= 2) silence.push([open, end]);
  }
  const json = stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1);
  let lufs: number | null = null;
  let truePeak: number | null = null;
  try {
    const j = JSON.parse(json);
    lufs = Number.isFinite(Number(j.input_i)) ? Number(j.input_i) : null;
    truePeak = Number.isFinite(Number(j.input_tp)) ? Number(j.input_tp) : null;
  } catch {
    /* 소리가 없는 영상 등 */
  }
  return { black, silence, lufs, truePeak };
}
