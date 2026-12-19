import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, link, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import {
  AUDIO_LEVELS, END_CARD_VOICE_AT, OUTRO_LEAD_SEC, coverRect, contentDuration, dbToGain, displayTitle, layoutY, segmentDuration, totalDuration,
  type SfxName, type Segment, type Timeline, type Utterance,
} from '@cutlab/core';
import { buildSubtitles } from '@cutlab/templates/src/fit';
import { INTRO_SEC, brandingSfx, introAt } from '@cutlab/templates/src/components/Branding';
import { TRANSITION_AFTER, TRANSITION_BEFORE, transitionCuts, transitionSfx } from '@cutlab/templates/src/components/Transitions';
import { ensureSfx, sfxDir } from '../sfx';
import * as store from '../store';
import type { Preprocessed } from '../media/preprocess';

/**
 * CutLab 타임라인을 CapCut 데스크톱 프로젝트(draft)로 내보낸다.
 *
 * CapCut에는 공식 편집 API가 없어서, CapCut이 프로젝트를 저장하는 JSON(draft_info.json 등)을 직접 만든다.
 * 형식은 CapCut 9.5(mac)에서 확인했고 assets/capcut/template.json에 개인 정보를 지운 틀이 있다.
 * 비공식 형식이라 CapCut 업데이트로 바뀔 수 있다. CapCut이 켜져 있으면 목록 파일을 덮어쓸 수 있어 막는다.
 */

const TEMPLATE_FILE = join(dirname(fileURLToPath(import.meta.url)), '../../assets/capcut/template.json');
const CANVAS_W = 1080;
const CANVAS_H = 1920;
/** 렌더(px) 글자 크기 → CapCut 글자 크기 단위. 실제 화면을 비교해 맞춘 값 */
const PX_PER_CAPCUT_SIZE = 7.1;
const LINE_HEIGHT = 1.22;
const SUB_MAX_CHARS = 18;

export const capcutDraftRoot = () =>
  process.env.CAPCUT_DRAFT_DIR || join(homedir(), 'Movies/CapCut/User Data/Projects/com.lveditor.draft');

export async function isCapcutRunning(): Promise<boolean> {
  try {
    await execa('pgrep', ['-x', 'CapCut']);
    return true;
  } catch {
    return false;
  }
}

type Json = Record<string, any>;
type Template = {
  capcutVersion: string;
  draft: Json;
  materialKeys: string[];
  video: { segment: Json; material: Json; aux: Record<string, Json>; audioFade: Json };
  audio: { segment: Json; material: Json; aux: Record<string, Json> };
  meta: Json;
  rootEntry: Json;
  files: Record<string, Json>;
};

const uid = () => randomUUID().toUpperCase();
const us = (sec: number) => Math.round(sec * 1e6);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const toCapcutSize = (px: number) => Math.round((px / PX_PER_CAPCUT_SIZE) * 10) / 10;
/** 캔버스 px 좌표 → CapCut 위치 값(가운데 0, 오른쪽·위로 +1) */
const posX = (cx: number) => (cx - CANVAS_W / 2) / (CANVAS_W / 2);
const posY = (cy: number) => (CANVAS_H / 2 - cy) / (CANVAS_H / 2);

/** PNG 머리말(IHDR)에서 너비·높이를 읽는다. PNG가 아니면 undefined */
async function pngSize(file: string): Promise<{ w: number; h: number } | undefined> {
  const { open } = await import('node:fs/promises');
  const fh = await open(file, 'r');
  try {
    const buf = Buffer.alloc(24);
    await fh.read(buf, 0, 24, 0);
    if (buf.readUInt32BE(0) !== 0x89504e47 || buf.toString('ascii', 12, 16) !== 'IHDR') return undefined;
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  } finally {
    await fh.close();
  }
}

/** 참고 스타일 자막의 [강조] 색(Subtitle.tsx와 같은 규칙) */
const referenceAccent = (text: string) => {
  if (/위험|배신|죽|싸움|갈등|분노|화가/.test(text)) return '#ff4d6d';
  if (/\d|돈|비용|점수|만원|핵심/.test(text)) return '#ffd600';
  if (/사랑|여성|남성|여자|남자/.test(text)) return '#5ce1e6';
  return '#ffad66';
};

/** "[강조]" 표기를 지우고 강조 구간(글자 범위)을 돌려준다. */
export function parseAccent(text: string): { plain: string; accents: Array<[number, number]> } {
  let plain = '';
  const accents: Array<[number, number]> = [];
  for (const part of text.split(/(\[[^\[\]]+\])/)) {
    if (!part) continue;
    const inner = /^\[([^\[\]]+)\]$/.exec(part)?.[1];
    if (inner) {
      accents.push([plain.length, plain.length + inner.length]);
      plain += inner;
    } else plain += part;
  }
  return { plain, accents };
}

/** 긴 자막을 CapCut이 줄바꿈하지 않아도 화면에 들어가게 짧은 조각으로 나눈다(글자 수 비율로 시간 배분). */
function splitCue(c: { start: number; end: number; text: string }) {
  if (parseAccent(c.text).plain.length <= SUB_MAX_CHARS) return [c];
  const words = c.text.match(/\[[^\]]+\]|[^\s]+/g) ?? [c.text];
  const parts: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && parseAccent(`${cur} ${w}`).plain.length > SUB_MAX_CHARS) { parts.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) parts.push(cur);
  const total = parts.reduce((n, p) => n + p.length, 0);
  let at = c.start;
  return parts.map((text) => {
    const start = at;
    at += ((c.end - c.start) * text.length) / total;
    return { start, end: at, text };
  });
}

/** 완성 영상에서 그대로 잘라 얹는 구간(초): 움직이는 효과(오프닝 띠·전환)는 CapCut에서 똑같이 만들 수 없어서 */
export function bakedWindows(t: Timeline): Array<[number, number]> {
  const content = contentDuration(t);
  const out: Array<[number, number]> = [];
  const b = t.branding;
  const at = introAt(t);
  if (b?.intro && content - at > INTRO_SEC) out.push([at, at + INTRO_SEC]);
  for (const c of transitionCuts(t)) out.push([Math.max(0, c.at - TRANSITION_BEFORE), Math.min(content, c.at + TRANSITION_AFTER)]);
  out.sort((x, y) => x[0] - y[0]);
  // 겹치거나 맞닿은 구간은 하나로
  const merged: Array<[number, number]> = [];
  for (const w of out) {
    const last = merged[merged.length - 1];
    if (last && w[0] <= last[1] + 0.05) last[1] = Math.max(last[1], w[1]);
    else merged.push([...w]);
  }
  return merged;
}

/** 완성 영상(output.mp4)의 [start, start+dur]를 소리 없이 잘라 낸다(프레임 정확하게 다시 인코딩) */
async function cutFromOutput(output: string, start: number, dur: number, out: string): Promise<void> {
  await execa('ffmpeg', ['-v', 'error', '-y', '-ss', start.toFixed(3), '-i', output, '-t', dur.toFixed(3), '-an', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', out]);
}

export type BadgeRenderer = (o: { timeline: Timeline; channelLogoSrc?: string; output: string; publicDir: string }) => Promise<void>;

/** 기본 코너 배지 그리기(Remotion). 테스트에서는 바꿔 끼운다 */
const defaultBadgeRenderer: BadgeRenderer = async (o) => {
  const { renderChannelBadge } = await import('@cutlab/templates/src/node');
  await renderChannelBadge({ props: { timeline: o.timeline, ...(o.channelLogoSrc && { channelLogoSrc: o.channelLogoSrc }) }, output: o.output, publicDir: o.publicDir });
};

export type ExportResult = { name: string; folder: string; duration: number; notes: string[] };

/** 프로젝트를 CapCut 프로젝트 폴더에 새 프로젝트로 만든다. */
export async function exportCapcutDraft(id: string, opts: { root?: string; name?: string; renderBadge?: BadgeRenderer } = {}): Promise<ExportResult> {
  const root = opts.root ?? capcutDraftRoot();
  if (!existsSync(root)) throw new Error('CapCut 프로젝트 폴더를 찾지 못했어요. CapCut을 한 번 실행한 뒤 다시 시도해 주세요');
  const tpl: Template = JSON.parse(await readFile(TEMPLATE_FILE, 'utf8'));
  const p = await store.getProject(id);
  const t = (await store.loadTimeline(id))!;
  const pre = (await store.loadJson<Preprocessed>(id, 'preprocess.json'))!;
  const utterances = (await store.loadJson<Utterance[]>(id, 'utterances.json')) ?? [];
  const dir = store.projectDir(id);

  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const name = opts.name ?? `CutLab_${p.work.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 30)}_${stamp}`;
  const dst = join(root, name);
  if (existsSync(dst)) throw new Error(`같은 이름의 CapCut 프로젝트가 이미 있어요: ${name}`);
  await mkdir(join(dst, 'media'), { recursive: true });

  // CapCut이 읽을 수 있게 미디어를 프로젝트 폴더 안에 둔다(같은 디스크면 하드링크).
  const place = async (src: string, as: string) => {
    const out = join(dst, 'media', as);
    await link(src, out).catch(() => copyFile(src, out));
    return out;
  };
  const sourcePath = await place(join(dir, p.sourceFile), `source${extname(p.sourceFile).toLowerCase() || '.mp4'}`);

  const y = layoutY(t.format, t.layout, t.editingPreset);
  const M: Record<string, Json[]> = Object.fromEntries(tpl.materialKeys.map((k) => [k, []]));
  const draft: Json = { ...clone(tpl.draft), id: uid(), name: '', create_time: 0, update_time: 0 };
  draft.canvas_config = { ratio: '9:16', width: CANVAS_W, height: CANVAS_H, background: null };
  draft.fps = 30;

  // ---------- 영상 ----------
  const [cx0, cy0, cw, ch] = t.source.crop;
  const frameW = pre.width || cw;
  const frameH = pre.height || ch;
  const box = { x: 0, y: y.videoY, W: CANVAS_W, H: y.videoH };
  const videoTrack: Json = { id: uid(), type: 'video', segments: [], flag: 0, attribute: 0, name: '', is_default_name: true };
  const bg = y.background;
  const volumeOf = (seg: Segment) =>
    seg.type === 'freeze' ? 0
      : seg.type === 'narrate' && (t.narrationMode === 'caption' || seg.narrationMuted) ? 1
        : dbToGain(seg.type === 'narrate' ? AUDIO_LEVELS.bedDb : AUDIO_LEVELS.speechDb);

  let cursor = 0;
  const narrationClips: Array<{ file: string; at: number; dur: number }> = [];
  for (const seg of t.segments) {
    const dur = segmentDuration(seg);
    // 렌더(VideoBox)와 같은 배치: 참고 스타일은 칸에 맞춘 뒤 확대, 그 밖에는 포커스 기준으로 칸을 채움
    const [fx, fy] = seg.effect?.focus ?? [t.layout?.focusX ?? 0.5, t.layout?.focusY ?? 0.5];
    let k: number, tx: number, ty: number;
    if (t.editingPreset) {
      k = Math.min(box.W / cw, box.H / ch) * y.videoZoom;
      tx = (box.W - cw * k) / 2;
      ty = (box.H - ch * k) / 2;
    } else ({ scale: k, tx, ty } = coverRect(cw, ch, box.W, box.H, fx, fy));
    const punch = seg.effect?.punch ?? 1;
    // 확대(punch)는 칸 가운데를 기준으로
    k *= punch;
    tx = box.W / 2 - (box.W / 2 - tx) * punch;
    ty = box.H / 2 - (box.H / 2 - ty) * punch;
    // 칸 안에 보이는 부분(캔버스 좌표)과, 그에 해당하는 원본 영역
    const left = Math.max(0, tx), right = Math.min(box.W, tx + cw * k);
    const top = Math.max(0, ty), bottom = Math.min(box.H, ty + ch * k);
    const sx0 = cx0 + (left - tx) / k, sx1 = cx0 + (right - tx) / k;
    const sy0 = cy0 + (top - ty) / k, sy1 = cy0 + (bottom - ty) / k;
    const visW = right - left, visH = bottom - top;
    const srcW = sx1 - sx0, srcH = sy1 - sy0;
    const fit = Math.min(CANVAS_W / srcW, CANVAS_H / srcH);
    const scale = visW / (srcW * fit);

    const mat = clone(tpl.video.material);
    const fade = { ...clone(tpl.video.audioFade), id: uid() };
    Object.assign(mat, {
      id: uid(), path: sourcePath, material_name: basename(sourcePath), width: frameW, height: frameH,
      duration: us(pre.duration), has_audio: true, audio_fade: fade,
      crop: {
        upper_left_x: sx0 / frameW, upper_left_y: sy0 / frameH, upper_right_x: sx1 / frameW, upper_right_y: sy0 / frameH,
        lower_left_x: sx0 / frameW, lower_left_y: sy1 / frameH, lower_right_x: sx1 / frameW, lower_right_y: sy1 / frameH,
      },
    });
    M.videos.push(mat);
    M.audio_fades.push(fade);
    const refs: string[] = [];
    for (const [key, aux] of Object.entries(tpl.video.aux)) {
      const a = { ...clone(aux), id: uid() };
      if (key === 'canvases') Object.assign(a, bg ? { type: 'canvas_color', color: bg, blur: 0 } : { type: 'canvas_blur', blur: 0.375 });
      M[key].push(a);
      refs.push(a.id);
    }
    const s = clone(tpl.video.segment);
    const srcStart = seg.type === 'freeze' ? seg.src : seg.src[0];
    const vol = volumeOf(seg);
    Object.assign(s, {
      id: uid(), material_id: mat.id, extra_material_refs: refs, volume: vol, last_nonzero_volume: vol || 1,
      source_timerange: { start: us(srcStart), duration: us(dur) },
      target_timerange: { start: us(cursor), duration: us(dur) },
      uniform_scale: { on: true, value: scale },
    });
    s.clip = { ...s.clip, scale: { x: scale, y: scale }, transform: { x: posX(left + visW / 2), y: posY(box.y + top + visH / 2) } };
    videoTrack.segments.push(s);
    if (seg.type !== 'dialogue' && seg.audio && t.narrationMode !== 'caption' && !seg.narrationMuted) {
      narrationClips.push({ file: join(dir, seg.audio.file), at: cursor, dur: Math.min(seg.audio.durationMs / 1000, dur) });
    }
    cursor += dur;
  }
  // 구간들(원본 영상) 길이. 제목·자막·로고는 여기까지, 엔딩 카드는 그 뒤에 붙는다
  const total = contentDuration(t);
  const notes: string[] = [];
  // 완성 영상이 지금 대본으로 만든 것일 때만 움직이는 효과를 잘라 쓴다
  const outputFile = join(dir, 'output.mp4');
  const outputFresh = existsSync(outputFile) && (await stat(outputFile)).mtimeMs >= (await stat(join(dir, 'timeline.json'))).mtimeMs;
  const b = t.branding;
  const wantsBaked = !!(b?.intro || b?.endCard || transitionCuts(t).length);
  if (wantsBaked && !outputFresh) notes.push('완성 영상이 없거나 대본보다 오래돼서 오프닝 띠·전환 효과·엔딩 카드는 빠졌어요. 다시 렌더링한 뒤 보내 주세요');
  const bakedDir = join(dst, 'media', 'baked');
  if (outputFresh) await mkdir(bakedDir, { recursive: true });
  const endCard = !!(b?.endCard && outputFresh);
  const full = endCard ? totalDuration(t) : total;
  draft.duration = us(full);

  /** 화면 전체(1080×1920) 클립·사진을 트랙에 얹는다(배율 1, 가운데) */
  const addFull = (track: Json, path: string, o: { type: 'video' | 'photo'; at: number; dur: number; renderIndex?: number; canvas?: boolean }) => {
    const mat = clone(tpl.video.material);
    Object.assign(mat, {
      id: uid(), type: o.type, path, material_name: basename(path), width: CANVAS_W, height: CANVAS_H,
      duration: us(o.type === 'photo' ? 3 * 3600 : o.dur), has_audio: false, audio_fade: null,
      crop: { upper_left_x: 0, upper_left_y: 0, upper_right_x: 1, upper_right_y: 0, lower_left_x: 0, lower_left_y: 1, lower_right_x: 1, lower_right_y: 1 },
    });
    M.videos.push(mat);
    const refs: string[] = [];
    for (const [key, aux] of Object.entries(tpl.video.aux)) {
      if (key === 'canvases' && !o.canvas) continue;
      const a = { ...clone(aux), id: uid() };
      if (key === 'canvases') Object.assign(a, { type: 'canvas_color', color: bg ?? '#000000', blur: 0 });
      M[key].push(a);
      refs.push(a.id);
    }
    const seg = clone(tpl.video.segment);
    Object.assign(seg, {
      id: uid(), material_id: mat.id, extra_material_refs: refs, volume: 0, last_nonzero_volume: 1,
      source_timerange: { start: 0, duration: us(o.dur) }, target_timerange: { start: us(o.at), duration: us(o.dur) },
      ...(o.renderIndex && { render_index: o.renderIndex, track_render_index: 1 }), uniform_scale: { on: true, value: 1 },
    });
    seg.clip = { ...seg.clip, scale: { x: 1, y: 1 }, transform: { x: 0, y: 0 } };
    track.segments.push(seg);
  };
  // 엔딩 카드(좋아요·구독)는 완성 영상 끝을 잘라 영상 트랙 맨 뒤에 잇는다
  if (endCard) {
    const file = join(bakedDir, 'end-card.mp4');
    await cutFromOutput(outputFile, total, full - total, file);
    addFull(videoTrack, file, { type: 'video', at: total, dur: full - total, canvas: true });
  }

  // ---------- 글자 ----------
  const textTrack = (): Json => ({ id: uid(), type: 'text', segments: [], flag: 0, attribute: 0, name: '', is_default_name: true });
  const addText = (track: Json, text: string, start: number, end: number, o: { cy: number; px: number; color: string; accent?: string; renderIndex: number }) => {
    const { plain, accents } = parseAccent(text);
    if (!plain.trim() || end <= start) return;
    const size = toCapcutSize(o.px);
    const style = (color: string, range: [number, number]) => ({
      fill: { alpha: 1, content: { render_type: 'solid', solid: { alpha: 1, color: rgb(color) } } },
      strokes: [{ content: { render_type: 'solid', solid: { alpha: 1, color: [0, 0, 0] } }, width: 0.08 }],
      font: { id: '', path: '' }, size, bold: true, range,
    });
    // 강조 구간은 accent 색, 나머지는 기본 색으로 글자 범위를 나눈다
    const styles: Json[] = [];
    let at = 0;
    for (const [a, b] of accents) {
      if (a > at) styles.push(style(o.color, [at, a]));
      styles.push(style(o.accent ?? o.color, [a, b]));
      at = b;
    }
    if (at < plain.length) styles.push(style(o.color, [at, plain.length]));
    const anim = { ...clone(tpl.video.aux.material_animations), id: uid() };
    M.material_animations.push(anim);
    const mat = {
      id: uid(), type: 'text', content: JSON.stringify({ text: plain, styles }),
      font_size: size, text_size: 30, text_color: o.color, border_color: '#000000', border_width: 0.08, border_alpha: 1,
      bold_width: 0, alignment: 1, typesetting: 0, line_spacing: 0.02, letter_spacing: 0, line_max_width: 0.9,
      global_alpha: 1, check_flag: 15, base_content: '', name: '', words: { start_time: [], end_time: [], text: [] },
      fonts: [], font_path: '', font_name: '', background_alpha: 1, background_color: '', background_style: 0,
      has_shadow: false, add_type: 0, text_alpha: 1, recognize_type: 0, sub_type: 0, shape_clip_x: false, shape_clip_y: false,
      use_effect_default_color: true, is_rich_text: false, language: '',
    };
    M.texts.push(mat);
    const s = clone(tpl.video.segment);
    for (const key of ['is_tone_modify', 'reverse', 'intensifies_audio', 'cartoon', 'hdr_settings']) delete s[key];
    Object.assign(s, {
      id: uid(), material_id: mat.id, extra_material_refs: [anim.id], source_timerange: null,
      target_timerange: { start: us(start), duration: Math.max(us(end - start), 100000) },
      render_index: o.renderIndex, track_render_index: 1, volume: 1,
      clip: { scale: { x: 1, y: 1 }, rotation: 0, transform: { x: 0, y: posY(o.cy) }, flip: { vertical: false, horizontal: false }, alpha: 1 },
    });
    track.segments.push(s);
  };

  const tracks: Json[] = [videoTrack];

  // ---------- 작품 로고(최하단) ----------
  // 렌더(WorkLogo)와 같은 크기: 높이 bottomSize×1.3, 폭 760을 넘으면 줄임. 사진 자료로 위 트랙에 얹는다.
  const logoFile = t.workLogo && y.bottomY !== null && existsSync(join(dir, t.workLogo.file)) ? join(dir, t.workLogo.file) : undefined;
  if (logoFile && t.workLogo && y.bottomY !== null) {
    const size = await pngSize(logoFile);
    if (size) {
      const path = await place(logoFile, 'work-logo.png');
      const boxH = Math.round(y.bottomSize * 1.3);
      const h = Math.min(boxH, Math.round(760 / t.workLogo.aspect));
      const w = h * t.workLogo.aspect;
      const mat = clone(tpl.video.material);
      Object.assign(mat, {
        id: uid(), type: 'photo', path, material_name: 'work-logo.png', width: size.w, height: size.h,
        duration: us(3 * 3600), has_audio: false, audio_fade: null,
        crop: { upper_left_x: 0, upper_left_y: 0, upper_right_x: 1, upper_right_y: 0, lower_left_x: 0, lower_left_y: 1, lower_right_x: 1, lower_right_y: 1 },
      });
      M.videos.push(mat);
      const refs: string[] = [];
      for (const [key, aux] of Object.entries(tpl.video.aux)) {
        if (key === 'canvases') continue; // 배경 캔버스는 메인 트랙에만
        const a = { ...clone(aux), id: uid() };
        M[key].push(a);
        refs.push(a.id);
      }
      const fit = Math.min(CANVAS_W / size.w, CANVAS_H / size.h);
      const scale = w / (size.w * fit);
      const seg = clone(tpl.video.segment);
      Object.assign(seg, {
        id: uid(), material_id: mat.id, extra_material_refs: refs, volume: 0, last_nonzero_volume: 1,
        source_timerange: { start: 0, duration: us(total) }, target_timerange: { start: 0, duration: us(total) },
        render_index: 13000, track_render_index: 1, uniform_scale: { on: true, value: scale },
      });
      seg.clip = { ...seg.clip, scale: { x: scale, y: scale }, transform: { x: 0, y: posY(y.bottomY + (boxH - h) / 2 + h / 2) } };
      tracks.push({ id: uid(), type: 'video', segments: [seg], flag: 0, attribute: 0, name: '', is_default_name: true });
    }
  }
  if (t.layout?.showSubtitles !== false) {
    const subs = textTrack();
    for (const cue of buildSubtitles(t, utterances)) {
      const isNarration = cue.kind === 'narration';
      const px = isNarration ? y.narrationSize : y.subtitleSize;
      const color = cue.kind === 'dialogue' ? y.dialogueColor : y.subtitleColor;
      for (const c of splitCue(cue)) {
        addText(subs, c.text, c.start, Math.min(c.end, total), {
          cy: (isNarration ? y.narrationY : y.subtitleY) + (px * LINE_HEIGHT) / 2, px, color,
          accent: t.editingPreset ? referenceAccent(c.text) : '#ff4d6d', renderIndex: 14000,
        });
      }
    }
    subs.segments.sort((a: Json, b: Json) => a.target_timerange.start - b.target_timerange.start);
    tracks.push(subs);
  }
  if (t.layout?.showTitle !== false || !t.editingPreset) {
    const titles = textTrack();
    const lineH = y.titleSize * LINE_HEIGHT;
    displayTitle(t).forEach((line, i) => addText(titles, line, 0, total, {
      cy: y.titleY + lineH * (i + 0.5) + (i === 1 ? y.accentDy : 0), px: y.titleSize, color: y.titleColor, accent: y.accentColor, renderIndex: 15000 + i,
    }));
    if (y.bottomY !== null && t.workTitle.trim() && !logoFile) {
      addText(titles, t.workTitle, 0, total, {
        cy: y.bottomY + (y.bottomSize * LINE_HEIGHT) / 2, px: y.bottomSize, color: y.bottomColor, accent: y.accentColor, renderIndex: 15010,
      });
    }
    tracks.push(titles);
  }

  // ---------- 채널 배지·움직이는 효과 ----------
  // 코너 배지: 투명 PNG를 오프닝 띠가 지나간 뒤부터 본편 끝까지
  const badgeFrom = introAt(t) + INTRO_SEC - 0.2;
  if (b?.intro && total - badgeFrom > 0.5) {
    const file = join(dst, 'media', 'channel-badge.png');
    try {
      await (opts.renderBadge ?? defaultBadgeRenderer)({ timeline: t, ...(b.logo && existsSync(join(dir, b.logo)) && { channelLogoSrc: b.logo }), output: file, publicDir: dir });
      const track: Json = { id: uid(), type: 'video', segments: [], flag: 0, attribute: 0, name: '', is_default_name: true };
      addFull(track, file, { type: 'photo', at: badgeFrom, dur: total - badgeFrom, renderIndex: 15500 });
      tracks.push(track);
    } catch (e) {
      notes.push(`채널 배지를 만들지 못했어요: ${(e as Error).message}`);
    }
  }
  // 오프닝 띠·전환 효과: 그 순간만 완성 영상에서 잘라 맨 위에 얹는다(아래 트랙은 그대로 고칠 수 있다)
  if (outputFresh) {
    const windows = bakedWindows(t);
    if (windows.length) {
      const track: Json = { id: uid(), type: 'video', segments: [], flag: 0, attribute: 0, name: '', is_default_name: true };
      for (const [i, [a, z]] of windows.entries()) {
        const file = join(bakedDir, `effect-${i + 1}.mp4`);
        await cutFromOutput(outputFile, a, z - a, file);
        addFull(track, file, { type: 'video', at: a, dur: z - a, renderIndex: 16000 });
      }
      tracks.push(track);
    }
  }

  // ---------- 소리 ----------
  const audioTrack = (): Json => ({ id: uid(), type: 'audio', segments: [], flag: 0, attribute: 0, name: '', is_default_name: true });
  const addAudio = async (track: Json, file: string, at: number, dur: number, vol: number, fadeIn = 0, fadeOut = 0, from = 0) => {
    const path = await place(file, `${track.segments.length}-${track.id.slice(0, 4)}-${basename(file)}`);
    const fileSec = await audioSeconds(path);
    const len = Math.min(dur, fileSec ? fileSec - from : dur);
    if (len <= 0.01) return 0;
    const mat = { ...clone(tpl.audio.material), id: uid(), name: basename(file), path, duration: us(fileSec || len), type: 'extract_music', music_id: randomUUID(), local_material_id: randomUUID() };
    M.audios.push(mat);
    const refs: string[] = [];
    for (const [key, aux] of Object.entries(tpl.audio.aux)) {
      const a = { ...clone(aux), id: uid() };
      if (key === 'audio_fades') Object.assign(a, { fade_in_duration: us(fadeIn), fade_out_duration: us(fadeOut) });
      M[key].push(a);
      refs.push(a.id);
    }
    const s = clone(tpl.audio.segment);
    Object.assign(s, {
      id: uid(), material_id: mat.id, extra_material_refs: refs, volume: vol, last_nonzero_volume: vol || 1,
      source_timerange: { start: us(from), duration: us(len) }, target_timerange: { start: us(at), duration: us(len) }, track_render_index: 1,
    });
    track.segments.push(s);
    return len;
  };
  if (narrationClips.length) {
    const nt = audioTrack();
    for (const n of narrationClips) await addAudio(nt, n.file, n.at, n.dur, 1);
    tracks.push(nt);
  }
  // 채널 음악·엔딩 내레이션 파일(렌더와 같은 조건)
  const has = (f?: string) => !!f && existsSync(join(dir, f));
  const introMusic = b?.intro && b.introMusic && has(b.introMusic.file) ? b.introMusic : undefined;
  const outro = endCard && has(b?.outro) ? b!.outro! : undefined;
  if (t.music && existsSync(join(dir, t.music.file))) {
    // 렌더(Music)와 같게: 채널 오프닝 음악이 있으면 그 뒤에 들어오고, 엔딩 음악이 있으면 그 앞에서 빠진다(곡 위치는 영상 시각과 같음)
    const start = introMusic ? introAt(t) + 0.6 : 0;
    const end = outro ? Math.max(1, total - OUTRO_LEAD_SEC + 1.5) : full;
    const mt = audioTrack();
    let pos = start;
    while (pos < end - 0.05) {
      const first = pos === start;
      const len = await addAudio(mt, join(dir, t.music.file), pos, end - pos, t.music.volume, first ? (introMusic ? 1.6 : t.music.fadeIn) : 0, t.music.fadeOut, first ? start : 0);
      if (len <= 0) break;
      pos += len;
    }
    if (mt.segments.length) tracks.push(mt);
  }
  if (introMusic) {
    // 훅 동안 낮게 깔리다 오프닝 띠(한 방)에서 살짝 올라오고 2초에 걸쳐 빠진다 → 일정한 음량 + 끝 페이드로
    const at = introAt(t) - introMusic.hitSec;
    const it = audioTrack();
    await addAudio(it, join(dir, introMusic.file), Math.max(0, at), introMusic.hitSec + 2.2 + Math.min(0, at), 0.4, 0.5, 1.8, Math.max(0, -at));
    tracks.push(it);
  }
  if (outro) {
    const ot = audioTrack();
    const at = Math.max(0, total - OUTRO_LEAD_SEC);
    await addAudio(ot, join(dir, outro), at, full - at, 0.45, 1, 0.3);
    tracks.push(ot);
  }
  if (endCard && b?.voice && has(b.voice.file)) {
    const vt = audioTrack();
    await addAudio(vt, join(dir, b.voice.file), total + END_CARD_VOICE_AT, full - total - END_CARD_VOICE_AT, 1);
    tracks.push(vt);
  }
  // 효과음: 오프닝·엔딩(휙·딸깍·띵)과 전환(휙·스윽)
  const sfx = [...(b?.intro ? brandingSfx(t).filter((c) => c.at < total) : []), ...(endCard ? brandingSfx(t).filter((c) => c.at >= total) : []), ...transitionSfx(t)]
    .filter((c, i, all) => all.findIndex((x) => x.name === c.name && Math.abs(x.at - c.at) < 1e-3) === i);
  if (sfx.length) {
    await ensureSfx();
    const st = audioTrack();
    for (const c of sfx.sort((x, y) => x.at - y.at)) {
      const file = join(sfxDir(), `${c.name as SfxName}.wav`);
      if (existsSync(file)) await addAudio(st, file, c.at, 2, dbToGain(AUDIO_LEVELS.sfxDb));
    }
    if (st.segments.length) tracks.push(st);
  }
  draft.tracks = tracks;
  draft.materials = { ...clone(tpl.draft.materials ?? {}), ...M };

  // ---------- 파일 쓰기 ----------
  const timelineId = draft.id;
  const projectId = uid();
  const now = Date.now() * 1000;
  const json = (x: unknown) => JSON.stringify(x);
  await writeFile(join(dst, 'draft_info.json'), json(draft));
  await mkdir(join(dst, 'Timelines', timelineId), { recursive: true });
  await writeFile(join(dst, 'Timelines', timelineId, 'draft_info.json'), json(draft));
  await writeFile(join(dst, 'Timelines', 'project.json'), json({
    config: { color_space: -1, hdr_vivid: false, mixed_track_mode_on: false, render_index_track_mode_on: false, use_float_render: false },
    create_time: now, id: projectId, main_timeline_id: timelineId,
    timelines: [{ create_time: now, id: timelineId, is_marked_delete: false, name: '타임라인 01', update_time: now }],
    update_time: now, version: 0,
  }));
  await writeFile(join(dst, 'timeline_layout.json'), json({ dockItems: [{ dockIndex: 0, ratio: 1, timelineIds: [timelineId], timelineNames: ['타임라인 01'] }], layoutOrientation: 1 }));
  for (const [file, content] of Object.entries(tpl.files)) await writeFile(join(dst, file), json(content));
  const draftId = uid();
  const meta = {
    ...clone(tpl.meta), draft_fold_path: dst, draft_root_path: root, draft_name: name, draft_id: draftId, draft_cover: '',
    tm_duration: us(full), tm_draft_create: now, tm_draft_modified: now,
  };
  await writeFile(join(dst, 'draft_meta_info.json'), json(meta));

  // CapCut 프로젝트 목록에 등록(처음 한 번 원래 목록을 백업)
  const rootMeta = join(root, 'root_meta_info.json');
  const list: Json = existsSync(rootMeta) ? JSON.parse(await readFile(rootMeta, 'utf8')) : { all_draft_store: [], draft_ids: 0, root_path: root };
  if (existsSync(rootMeta) && !existsSync(`${rootMeta}.cutlab-backup`)) await copyFile(rootMeta, `${rootMeta}.cutlab-backup`);
  list.all_draft_store = [{
    ...clone(tpl.rootEntry), draft_fold_path: dst, draft_root_path: root, draft_json_file: join(dst, 'draft_info.json'),
    draft_name: name, draft_id: draftId, draft_cover: '', tm_draft_create: now, tm_draft_modified: now, tm_duration: us(full),
    draft_timeline_materials_size: 0,
  }, ...(list.all_draft_store ?? [])];
  list.draft_ids = (list.draft_ids ?? 0) + 1;
  await writeFile(`${rootMeta}.tmp`, json(list));
  await rename(`${rootMeta}.tmp`, rootMeta);
  return { name, folder: dst, duration: full, notes };
}

async function audioSeconds(file: string): Promise<number> {
  try {
    const { stdout } = await execa('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
    return Number(stdout.trim()) || 0;
  } catch {
    return 0;
  }
}
