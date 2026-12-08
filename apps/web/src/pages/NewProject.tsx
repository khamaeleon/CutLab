import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_STYLE, TARGETS, estimateCost, targetLabel, type Style, type TargetSec, type WorkInfo } from '@cutlab/core';
import { api, mmss, type Clip, type LibraryItem, type VoiceOptions } from '../api';
import { ClipList } from '../new/ClipList';
import { SourcePicker } from '../new/SourcePicker';
import { StylePanel } from '../new/StylePanel';

const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const characters = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(':');
      return i < 0 ? { name: l, note: '' } : { name: l.slice(0, i).trim(), note: l.slice(i + 1).trim() };
    });

/** 서버 validateClips와 같은 규칙(화면에서 먼저 알려 주기용). */
function selectionProblem(clips: Clip[], items: LibraryItem[], target: number): string | null {
  if (!clips.length) return '사용할 클립을 하나 이상 골라 주세요';
  let total = 0;
  for (const c of clips) {
    const it = items.find((x) => x.id === c.libraryId);
    if (!it) return '라이브러리에서 클립을 찾을 수 없어요';
    if (!(c.end > c.start)) return `구간의 끝이 시작보다 앞이에요 (${it.title})`;
    if (c.start < 0 || c.end > it.duration + 0.5) return `구간이 영상 길이를 벗어났어요 (${it.title})`;
    total += c.end - c.start;
  }
  if (total < 10) return '선택한 구간이 너무 짧아요. 10초 이상 골라 주세요';
  if (total > 600) return `선택한 구간이 10분을 넘어요 (${mmss(total)}). 구간을 줄여 주세요`;
  const need = Math.ceil(target * 0.8);
  if (total < need) return `선택한 구간(${mmss(total)})이 목표 길이(${targetLabel(target)})보다 너무 짧아요. ${need}초 이상 고르거나 더 짧은 길이를 골라 주세요`;
  return null;
}

export const NewProject: React.FC<{ onCreated: (id: string) => void }> = ({ onCreated }) => {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [options, setOptions] = useState<VoiceOptions | null>(null);
  const [target, setTarget] = useState<TargetSec>(60);
  const [style, setStyle] = useState<Style>(DEFAULT_STYLE);
  const [f, setF] = useState({ title: '', year: '', director: '', cast: '', platforms: '', characters: '', synopsis: '', prompt: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => api.library().then(setItems).catch(() => undefined), []);
  useEffect(() => {
    void refresh();
    api.voices().then(setOptions).catch(() => undefined);
  }, [refresh]);
  const pending = items.some((i) => i.status === 'downloading' || i.status === 'processing');
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [pending, refresh]);

  const use = (it: LibraryItem) => {
    setClips((c) => [...c, { libraryId: it.id, start: 0, end: Math.round(Math.min(it.duration, 120) * 10) / 10 }]);
    if (it.attribution && !f.title) {
      setF((x) => ({ ...x, title: it.attribution!.title, year: it.attribution!.year ?? x.year, director: it.attribution!.creator ?? x.director }));
    }
  };

  const total = clips.reduce((s, c) => s + Math.max(0, c.end - c.start), 0);
  const problem = selectionProblem(clips, items, target);
  const cost = useMemo(
    () => estimateCost({ usedSec: total, targetSec: target, share: style.narrationShare === 'auto' ? 0.65 : style.narrationShare, model: 'gpt-5.4-mini' }),
    [total, target, style.narrationShare],
  );
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  // 입력칸에서 Enter를 눌러도 만들기가 시작되지 않도록, 버튼 클릭으로만 시작한다.
  const submit = async () => {
    if (problem) return setError(problem);
    if (!f.title.trim()) return setError('작품명을 입력해 주세요');
    const work: WorkInfo = {
      title: f.title.trim(),
      ...(f.year && { year: f.year.trim() }),
      ...(f.director && { director: f.director.trim() }),
      ...(f.cast && { cast: list(f.cast) }),
      ...(f.platforms && { platforms: list(f.platforms) }),
      ...(f.characters && { characters: characters(f.characters) }),
      ...(f.synopsis && { synopsis: f.synopsis.trim() }),
    };
    setBusy(true);
    setError('');
    try {
      onCreated((await api.create({ clips, work, prompt: f.prompt.trim(), targetSec: target, style })).id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, k: keyof typeof f, placeholder = '', area = false) => (
    <label className="field">
      <span>{label}</span>
      {area ? (
        <textarea aria-label={label} value={f[k]} onChange={set(k)} placeholder={placeholder} rows={3} />
      ) : (
        <input aria-label={label} value={f[k]} onChange={set(k)} placeholder={placeholder} />
      )}
    </label>
  );

  return (
    <form className="new-project" onSubmit={(e) => e.preventDefault()}>
      <SourcePicker items={items} onUse={use} onChanged={refresh} />

      <section className="card">
        <h3>2. 쓸 구간 정하기</h3>
        <ClipList clips={clips} items={items} onChange={setClips} />
        <p className="muted" data-testid="total">
          선택 구간 합계 {mmss(total)} · 10초~10분, 목표 길이의 80% 이상
        </p>
        {problem && clips.length ? <p className="error">{problem}</p> : null}
      </section>

      <section className="card">
        <h3>3. 작품 정보와 설정</h3>
        <div className="grid2">
          {field('작품명 *', 'title', '예: 네버랜드를 찾아서')}
          {field('연도', 'year', '2004')}
          {field('감독', 'director')}
          {field('출연 (쉼표로 구분)', 'cast', '조니 뎁, 케이트 윈슬렛')}
          {field('시청 가능 플랫폼 (쉼표로 구분)', 'platforms', '쿠팡플레이, 티빙')}
        </div>
        {field('등장인물 (한 줄에 "이름: 설명")', 'characters', '배리: 슬럼프에 빠진 극작가\n피터: 마음을 닫은 셋째 아들', true)}
        {field('줄거리 메모', 'synopsis', '이 장면 전후 상황을 짧게 적어 주면 내레이션이 정확해져요', true)}
        {field('프롬프트 (선택)', 'prompt', '비워 두면 AI가 장면을 분석해서 알아서 구성해요', true)}

        <fieldset className="targets">
          <legend>만들 길이</legend>
          {TARGETS.map((t) => (
            <label key={t.sec} className={target === t.sec ? 'on' : ''}>
              <input type="radio" name="target" value={t.sec} checked={target === t.sec} onChange={() => setTarget(t.sec)} />
              {t.label}
            </label>
          ))}
        </fieldset>
        <StylePanel style={style} options={options} onChange={setStyle} />

        <p className="cost" data-testid="cost">
          예상 비용 약 {cost.krw.toLocaleString()}원 <span className="muted small">(실제 사용량으로 기록돼요)</span>
        </p>
        {error ? <p className="error">{error}</p> : null}
        <button className="primary" type="button" onClick={() => void submit()} disabled={busy || !!problem}>
          {busy ? '시작하는 중…' : '초안 만들기'}
        </button>
      </section>
    </form>
  );
};
