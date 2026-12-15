import React from 'react';
import { BACKGROUNDS, FONTS, LAYOUT_BASE, TEXT_COLORS, TEXT_SWATCHES, layoutY, type FontId, type FormatId, type Layout } from '@cutlab/core';
import '@cutlab/templates/src/fonts';

const FONT_GROUPS = [...new Set(FONTS.map((f) => f.group))];

/** layout에서 한 값을 바꾸고, 기본값이면 지운다(빈 layout은 undefined). */
export function setLayout(layout: Layout | undefined, patch: Partial<Layout>, defaults: Partial<Layout> = {}): Layout | undefined {
  const next: Layout = { ...(layout ?? {}), ...patch };
  for (const [k, v] of Object.entries(patch) as Array<[keyof Layout, unknown]>) {
    if (v === undefined || (defaults[k] !== undefined && String(v).toLowerCase() === String(defaults[k]).toLowerCase())) delete next[k];
  }
  return Object.keys(next).length ? next : undefined;
}

/** 배경색: 기본(포맷 그대로), 견본 6가지, 직접 고르기 */
export const BackgroundPicker: React.FC<{ format: FormatId; layout?: Layout; onChange: (l: Layout | undefined) => void }> = ({ format, layout, onChange }) => {
  const base = LAYOUT_BASE[format];
  const bg = layout?.background ?? base.background ?? '#2a0a10';
  const setBg = (v: string | undefined) => onChange(setLayout(layout, { background: v }, { background: base.background ?? undefined }));
  return (
    <div className="lm-bg" role="radiogroup" aria-label="배경색">
      <label className={!layout?.background ? 'on' : ''} title={format === 'movie-message' ? '기본(극장풍)' : '기본'}>
        <input type="radio" name={`bg-${format}`} aria-label="배경색 기본" checked={!layout?.background} onChange={() => setBg(undefined)} />
        <span className="sw default" />
      </label>
      {BACKGROUNDS.map((b) => (
        <label key={b.id} className={layout?.background?.toLowerCase() === b.id ? 'on' : ''} title={b.label}>
          <input type="radio" name={`bg-${format}`} aria-label={`배경색 ${b.label}`} checked={layout?.background?.toLowerCase() === b.id} onChange={() => setBg(b.id)} />
          <span className="sw" style={{ background: b.id }} />
        </label>
      ))}
      <label className="custom" title="직접 고르기">
        <input type="color" aria-label="배경색 직접 고르기" value={/^#[0-9a-f]{6}$/i.test(bg) ? bg : '#000000'} onChange={(e) => setBg(e.target.value)} />
      </label>
    </div>
  );
};

const TEXTS = [
  { key: 'titleColor', label: '제목 색' },
  { key: 'accentColor', label: '강조 색' },
  { key: 'subtitleColor', label: '내레이션 자막 색' },
  { key: 'dialogueColor', label: '대사 자막 색' },
  { key: 'bottomColor', label: '하단 제목 색' },
] as const;
const TYPOGRAPHY = [
  { id: 'title', label: '제목', fontKey: 'titleFont', sizeKey: 'titleSize', defaultSize: (format: FormatId) => format === 'story-recap' ? 92 : 84, defaultFont: 'Black Han Sans', min: 24, max: 180 },
  { id: 'subtitle', label: '대사 자막', fontKey: 'subtitleFont', sizeKey: 'subtitleSize', defaultSize: (format: FormatId) => format === 'story-recap' ? 64 : 60, defaultFont: 'Pretendard', min: 18, max: 120 },
  { id: 'narration', label: '내레이션 자막', fontKey: 'narrationFont', sizeKey: null, defaultSize: () => 0, defaultFont: 'Black Han Sans', min: 0, max: 0 },
  { id: 'bottom', label: '하단 제목', fontKey: 'bottomFont', sizeKey: 'bottomSize', defaultSize: () => 72, defaultFont: 'Black Han Sans', min: 18, max: 120 },
] as const;

/** 글자 색: 상단 제목, [강조] 단어, 자막, 하단 제목 각각 견본 또는 직접 고르기 */
type TextProps = { format: FormatId; layout?: Layout; onChange: (l: Layout | undefined) => void };

/** typography=false면 색만 보여 주고, 글꼴·크기는 TextTypography로 따로 둔다(5단계는 카드를 나눈다). */
export const TextColors: React.FC<TextProps & { typography?: boolean }> = ({ format, layout, onChange, typography = true }) => {
  const y = layoutY(format, layout);
  const def = TEXT_COLORS[format];
  return (
    <div className="text-colors">
      {TEXTS.map((t) => {
        const cur = y[t.key].toLowerCase();
        const set = (v: string) => onChange(setLayout(layout, { [t.key]: v }, { [t.key]: def[t.key] }));
        return (
          <div key={t.key} className="tc-row">
            <span className="tc-name">{t.label}</span>
            <div className="lm-bg" role="radiogroup" aria-label={t.label + ' 견본'}>
              {TEXT_SWATCHES.map((s) => (
                <label key={s.id} className={cur === s.id ? 'on' : ''} title={s.label}>
                  <input type="radio" name={`${t.key}-${format}`} aria-label={`${t.label} ${s.label}`} checked={cur === s.id} onChange={() => set(s.id)} />
                  <span className="sw" style={{ background: s.id }} />
                </label>
              ))}
              <label className="custom" title="직접 고르기">
                <input type="color" aria-label={t.label} value={cur} onChange={(e) => set(e.target.value)} />
              </label>
            </div>
          </div>
        );
      })}
      {typography ? <TypographyRows format={format} layout={layout} onChange={onChange} /> : null}
      {format === 'movie-message' ? <p className="muted small">명작 메시지형에는 하단 제목이 없어요. 하단 제목 색은 스토리형에만 쓰여요.</p> : null}
    </div>
  );
};

const TypographyRows: React.FC<TextProps> = ({ format, layout, onChange }) => (
  <>
    {TYPOGRAPHY.map((t) => {
      const fontKey = t.fontKey as 'titleFont' | 'subtitleFont' | 'narrationFont' | 'bottomFont';
      const sizeKey = t.sizeKey as 'titleSize' | 'subtitleSize' | 'bottomSize' | null;
      const defaultSize = t.defaultSize(format);
      const size = sizeKey ? layout?.[sizeKey] ?? defaultSize : 0;
      const font = layout?.[fontKey] ?? t.defaultFont;
      const setFont = (f: FontId) => onChange(setLayout(layout, { [fontKey]: f }, { [fontKey]: t.defaultFont }));
      const setSize = (value: number) => sizeKey && onChange(setLayout(layout, { [sizeKey]: value }, { [sizeKey]: defaultSize }));
      return (
        <div key={t.id} className="tc-row typography-row">
          <span className="tc-name">{t.label}</span>
          <div className="row">
            <select aria-label={`${t.label} 폰트`} value={font} style={{ fontFamily: `"${font}"` }} onChange={(e) => setFont(e.target.value as FontId)}>
              {FONT_GROUPS.map((g) => (
                <optgroup key={g} label={g}>
                  {FONTS.filter((f) => f.group === g).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </optgroup>
              ))}
            </select>
            {sizeKey ? <>
              <input aria-label={`${t.label} 글자 크기`} type="range" min={t.min} max={t.max} step="1" value={size} onChange={(e) => setSize(Number(e.target.value))} />
              <strong>{size}px</strong>
            </> : <span className="muted small" title="내레이션 자막 크기는 대사 자막 크기를 따라요">대사 자막 크기</span>}
          </div>
        </div>
      );
    })}
  </>
);

/** 글꼴·크기만(5단계 '글꼴·크기' 카드) */
export const TextTypography: React.FC<TextProps> = (props) => (
  <div className="text-colors">
    <TypographyRows {...props} />
  </div>
);
