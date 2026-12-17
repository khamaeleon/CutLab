import React from 'react';
import { defaultRecipe, type StyleRecipe } from '@cutlab/core';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 참고 숏츠에서 뽑은 스타일 레시피. 숫자는 대략값이라 사용자가 고칠 수 있다. */
export const RecipeCard: React.FC<{ recipe: StyleRecipe; onChange: (r: StyleRecipe) => void }> = ({ recipe, onChange }) => {
  const set = (patch: Partial<StyleRecipe>) => onChange({ ...recipe, ...patch });
  const num = (v: string, lo: number, hi: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && v.trim() !== '' ? clamp(n, lo, hi) : fallback;
  };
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
        <label>목표 길이(초)
          <input type="number" min={30} max={180} value={Math.round(recipe.targetSec)} aria-label="목표 길이(초)" onChange={(e) => set({ targetSec: num(e.target.value, 30, 180, recipe.targetSec) })} />
        </label>
        <label>평균 컷 길이(초)
          <input type="number" min={1} max={10} step={0.1} value={recipe.avgCutSec} aria-label="평균 컷 길이(초)" onChange={(e) => set({ avgCutSec: num(e.target.value, 1, 10, recipe.avgCutSec) })} />
        </label>
        <label>내레이션 개수
          <input type="number" min={0} max={5} value={recipe.narrationCount} aria-label="내레이션 개수" onChange={(e) => set({ narrationCount: Math.round(num(e.target.value, 0, 5, recipe.narrationCount)) })} />
        </label>
      </div>
      <h4>흐름</h4>
      <ol className="n2-acts">
        {recipe.acts.map((a, i) => (
          <li key={i}>
            <span className="n2-act-time">{Math.round(a.startSec)}–{Math.round(a.endSec)}초</span>
            <input aria-label={`${i + 1}번 구간 역할`} value={a.role} onChange={(e) => setAct(i, { role: e.target.value })} />
            <input aria-label={`${i + 1}번 구간 설명`} value={a.description} onChange={(e) => setAct(i, { description: e.target.value })} />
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
