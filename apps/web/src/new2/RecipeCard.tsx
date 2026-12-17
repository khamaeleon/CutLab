import React, { useEffect, useState } from 'react';
import { defaultRecipe, type StyleRecipe } from '@cutlab/core';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 숫자 칸: 입력하는 동안은 글 그대로 두고, 칸을 벗어나거나 Enter를 누르면 범위에 맞춰 반영한다. */
const NumberField: React.FC<{ label: string; value: number; min: number; max: number; integer?: boolean; onCommit: (n: number) => void }> = ({ label, value, min, max, integer, onCommit }) => {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(n)) { setDraft(String(value)); return; }
    const next = clamp(integer ? Math.round(n) : n, min, max);
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };
  return (
    <label>{label}
      <input type="text" inputMode={integer ? 'numeric' : 'decimal'} aria-label={label} value={draft}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }} />
    </label>
  );
};

/** 참고 숏츠에서 뽑은 스타일 레시피. 숫자는 대략값이라 사용자가 고칠 수 있다. */
export const RecipeCard: React.FC<{ recipe: StyleRecipe; onChange: (r: StyleRecipe) => void }> = ({ recipe, onChange }) => {
  const set = (patch: Partial<StyleRecipe>) => onChange({ ...recipe, ...patch });
  const setAct = (i: number, patch: Partial<StyleRecipe['acts'][number]>) =>
    set({ acts: recipe.acts.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const color = (k: keyof StyleRecipe['colors'], label: string) => (
    <label className="n2-color">
      <input type="color" aria-label={label} value={recipe.colors[k]} onChange={(e) => set({ colors: { ...recipe.colors, [k]: e.target.value } })} />
      <span>{label}</span>
    </label>
  );
  return (
    <section className="card n2-recipe" aria-label="스타일 레시피">
      <h3>스타일 레시피</h3>
      <p className="muted small">
        {recipe.source.videoId ? <>「{recipe.source.title || recipe.source.videoId}」에서 뽑았어요. 숫자는 대략값이라 고쳐도 돼요.</> : '기본 규칙(바로 만들기와 같음)에서 시작해요.'}
      </p>
      <div className="n2-numbers">
        <NumberField label="목표 길이(초)" value={Math.round(recipe.targetSec)} min={30} max={180} integer onCommit={(n) => set({ targetSec: n })} />
        <NumberField label="평균 컷 길이(초)" value={recipe.avgCutSec} min={1} max={10} onCommit={(n) => set({ avgCutSec: n })} />
        <NumberField label="내레이션 개수" value={recipe.narrationCount} min={0} max={5} integer onCommit={(n) => set({ narrationCount: n })} />
      </div>
      <h4>흐름</h4>
      <ol className="n2-acts">
        {recipe.acts.map((a, i) => (
          <li key={i}>
            <span className="n2-act-time">{Math.round(a.startSec)}–{Math.round(a.endSec)}초</span>
            <input aria-label={`${i + 1}번 구간 역할`} maxLength={200} value={a.role} onChange={(e) => setAct(i, { role: e.target.value })} />
            <input aria-label={`${i + 1}번 구간 설명`} maxLength={200} value={a.description} onChange={(e) => setAct(i, { description: e.target.value })} />
          </li>
        ))}
      </ol>
      <h4>화면 색</h4>
      <div className="n2-colors">
        {color('accent', '제목 강조')}
        {color('dialogue', '대사 자막')}
        {color('narration', '내레이션 자막')}
      </div>
      <button type="button" className="n2-reset" onClick={() => onChange(defaultRecipe(recipe.source))}>기본값으로</button>
    </section>
  );
};
