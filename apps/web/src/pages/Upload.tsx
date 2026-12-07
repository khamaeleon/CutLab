import React, { useState } from 'react';
import { TARGETS, type TargetSec, type WorkInfo } from '@cutlab/core';
import { api } from '../api';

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

export const Upload: React.FC<{ onCreated: (id: string) => void }> = ({ onCreated }) => {
  const [file, setFile] = useState<File | null>(null);
  const [f, setF] = useState({ title: '', year: '', director: '', cast: '', platforms: '', characters: '', synopsis: '', prompt: '' });
  const [target, setTarget] = useState<TargetSec>(60);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return setError('작품명을 입력해 주세요');
    if (!f.prompt.trim()) return setError('프롬프트를 입력해 주세요');
    if (!file) return setError('클립 파일을 선택해 주세요');
    const work: WorkInfo = {
      title: f.title.trim(),
      ...(f.year && { year: f.year.trim() }),
      ...(f.director && { director: f.director.trim() }),
      ...(f.cast && { cast: list(f.cast) }),
      ...(f.platforms && { platforms: list(f.platforms) }),
      ...(f.characters && { characters: characters(f.characters) }),
      ...(f.synopsis && { synopsis: f.synopsis.trim() }),
    };
    const form = new FormData();
    form.append('prompt', f.prompt.trim());
    form.append('targetSec', String(target));
    form.append('work', JSON.stringify(work));
    form.append('file', file);
    setBusy(true);
    setError('');
    try {
      onCreated((await api.create(form)).id);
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
    <form className="upload card" onSubmit={submit}>
      <h2>새 숏츠 만들기</h2>
      <label
        className={`drop ${file ? 'has-file' : ''}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
        }}
      >
        <input type="file" accept="video/*,.mov,.mp4" aria-label="클립 파일" onChange={(e) => setFile(e.target.files?.[0] ?? null)} hidden />
        {file ? `🎬 ${file.name} (${(file.size / 1024 / 1024).toFixed(1)}MB)` : '녹화한 클립을 끌어다 놓거나 클릭해서 고르세요 (10초~10분)'}
      </label>
      <fieldset className="targets">
        <legend>만들 길이</legend>
        {TARGETS.map((t) => (
          <label key={t.sec} className={target === t.sec ? 'on' : ''}>
            <input type="radio" name="target" value={t.sec} checked={target === t.sec} onChange={() => setTarget(t.sec)} />
            {t.label}
          </label>
        ))}
        <span className="muted small">클립은 목표 길이의 80% 이상이어야 해요</span>
      </fieldset>
      <div className="grid2">
        {field('작품명 *', 'title', '예: 네버랜드를 찾아서')}
        {field('연도', 'year', '2004')}
        {field('감독', 'director')}
        {field('출연 (쉼표로 구분)', 'cast', '조니 뎁, 케이트 윈슬렛')}
        {field('시청 가능 플랫폼 (쉼표로 구분)', 'platforms', '쿠팡플레이, 티빙')}
      </div>
      {field('등장인물 (한 줄에 "이름: 설명")', 'characters', '배리: 슬럼프에 빠진 극작가\n피터: 마음을 닫은 셋째 아들', true)}
      {field('줄거리 메모', 'synopsis', '이 장면 전후 상황을 짧게 적어 주면 내레이션이 정확해져요', true)}
      {field('프롬프트 *', 'prompt', '예: 피터가 마음을 여는 순간을 중심으로 감동적으로', true)}
      {error ? <p className="error">{error}</p> : null}
      <button className="primary" type="submit" disabled={busy}>
        {busy ? '올리는 중…' : '초안 만들기'}
      </button>
    </form>
  );
};
