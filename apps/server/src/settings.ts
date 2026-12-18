import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, LayoutSchema, type LayoutTemplate, type Settings } from '@cutlab/core';
import { loadConfig } from './config';
import { writeJsonAtomic } from './util/fs';

const file = () => join(loadConfig().home, 'settings.json');

export async function getSettings(): Promise<Settings> {
  if (!existsSync(file())) return structuredClone(DEFAULT_SETTINGS);
  const saved = JSON.parse(await readFile(file(), 'utf8')) as Partial<Settings>;
  return { ...DEFAULT_SETTINGS, ...saved, extras: { ...DEFAULT_SETTINGS.extras, ...(saved.extras ?? {}) }, branding: { ...DEFAULT_SETTINGS.branding, ...(saved.branding ?? {}) } };
}

/** 잘못된 값이면 이유를 담은 Error를 던진다. */
export function validateSettings(s: Settings): Settings {
  const name = s.channelName?.trim();
  if (!name || name.length > 40) throw new Error('채널 이름은 1~40자로 적어 주세요');
  const slots = [...new Set(s.uploadSlots)].sort();
  if (!slots.length || slots.length > 6) throw new Error('업로드 시간은 1~6개로 정해 주세요');
  for (const t of slots) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error(`업로드 시간 형식이 잘못됐어요: ${t} (예: 08:00)`);
  const icon = s.channelIcon?.trim();
  // 아이콘은 홈 폴더 안의 파일 이름만 허용한다(경로 탈출로 다른 파일을 읽어 가는 것을 막는다)
  if (icon && !/^[\w-]+\.(png|jpe?g|webp)$/i.test(icon)) throw new Error('채널 아이콘 파일 이름이 잘못됐어요');
  const handle = s.channelHandle?.trim();
  if (handle && !/^@[\w.-]{3,30}$/.test(handle)) throw new Error('채널 핸들은 @로 시작해 적어 주세요(예: @cokview)');
  const tagline = s.channelTagline?.trim();
  if (tagline && tagline.length > 40) throw new Error('채널 한 줄 소개는 40자 이내로 적어 주세요');
  const b = s.branding ?? DEFAULT_SETTINGS.branding;
  if (typeof b.intro !== 'boolean' || typeof b.endCard !== 'boolean') throw new Error('채널 오프닝·엔딩 설정이 잘못됐어요');
  const e = s.extras;
  if (![e.commentCard, e.sfx, e.fx].every((v) => typeof v === 'boolean')) throw new Error('부가 요소 설정이 잘못됐어요');
  const folders = [...new Set((s.watchFolders ?? []).map((f) => String(f).trim()).filter(Boolean))];
  if (folders.length > 10) throw new Error('영상 폴더는 10개까지 정할 수 있어요');
  for (const f of folders) if (!f.startsWith('/') && !f.startsWith('~')) throw new Error(`영상 폴더는 전체 경로로 적어 주세요: ${f} (예: ~/Movies)`);
  const raw = s.layoutTemplates ?? [];
  if (!Array.isArray(raw) || raw.length > 20) throw new Error('화면 구성 템플릿은 20개까지 저장할 수 있어요');
  const layoutTemplates: LayoutTemplate[] = raw.map((t) => {
    const tname = typeof t?.name === 'string' ? t.name.trim() : '';
    if (!tname || tname.length > 40) throw new Error('템플릿 이름은 1~40자로 적어 주세요');
    if (typeof t.id !== 'string' || !/^[\w-]{1,40}$/.test(t.id)) throw new Error('템플릿 정보가 잘못됐어요');
    const layout = LayoutSchema.safeParse(t.layout ?? {});
    if (!layout.success) throw new Error(`템플릿 «${tname}»의 화면 구성이 잘못됐어요`);
    const src = t.source;
    const source =
      src && typeof src.videoId === 'string' && /^[\w-]{6,20}$/.test(src.videoId)
        ? { videoId: src.videoId, title: String(src.title ?? '').slice(0, 200), channel: String(src.channel ?? '').slice(0, 100) }
        : undefined;
    return { id: t.id, name: tname, layout: layout.data, ...(source ? { source } : {}) };
  });
  return { ...s, channelIcon: icon || undefined, channelHandle: handle || undefined, channelTagline: tagline || undefined, branding: { intro: b.intro, endCard: b.endCard }, channelName: name, uploadSlots: slots, watchFolders: folders, layoutTemplates };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const cur = await getSettings();
  const next = validateSettings({ ...cur, ...patch, extras: { ...cur.extras, ...(patch.extras ?? {}) }, branding: { ...cur.branding, ...(patch.branding ?? {}) } });
  await mkdir(loadConfig().home, { recursive: true });
  await writeJsonAtomic(file(), next);
  return next;
}

export const settingsDir = () => loadConfig().home;
