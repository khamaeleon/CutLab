import React, { useState } from 'react';
import { LANGS, type Lang } from '@cutlab/core';
import { api } from '../api';

/** 같은 영상으로 다른 언어 버전을 새 프로젝트로 만든다. */
export const TranslatePanel: React.FC<{ id: string; disabled?: boolean; from?: { id: string; lang: string } }> = ({ id, disabled, from }) => {
  const [lang, setLang] = useState<Lang | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <section className="card translate">
      <h3>번역판</h3>
      {from ? (
        <p className="muted small">
          {LANGS.find((l) => l.id === from.lang)?.label ?? from.lang} 번역판이에요. <a href={`#/p/${encodeURIComponent(from.id)}`}>원본 보기</a>
        </p>
      ) : null}
      <div className="row">
        <select aria-label="번역 언어" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
          <option value="">언어 고르기</option>
          {LANGS.filter((l) => l.id !== 'ko').map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
        <button
          type="button"
          disabled={disabled || busy || !lang}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const r = await api.translate(id, lang as Lang);
              location.hash = `#/p/${encodeURIComponent(r.id)}`;
            } catch (e) {
              setError((e as Error).message);
            }
            setBusy(false);
          }}
        >
          {busy ? '번역하는 중…' : '번역판 만들기'}
        </button>
      </div>
      <p className="muted small">대본·제목·자막·썸네일 문구·설명을 번역하고 음성을 새로 만들어요. 원본 영상은 그대로 써요.</p>
      {error ? <p className="error small">{error}</p> : null}
    </section>
  );
};
