import React, { useState } from 'react';
import { api, type Metadata } from '../api';

/** 쇼츠 업로드에 쓸 제목 후보·해시태그·설명(복사해서 붙여 넣기). 다시 추천받을 수 있다. */
export const UploadInfo: React.FC<{ id: string; metadata?: Metadata | null }> = ({ id, metadata }) => {
  const [meta, setMeta] = useState<Metadata | null>(metadata ?? null);
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied((k) => (k === key ? '' : k)), 1500); }
    catch { setError('복사하지 못했어요. 글자를 직접 선택해 복사해 주세요'); }
  };
  const again = async () => {
    setBusy(true); setError('');
    try { setMeta(await api.metadata(id)); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const Copy: React.FC<{ k: string; text: string; label?: string }> = ({ k, text, label = '복사' }) => (
    <button type="button" className="ghost small" onClick={() => void copy(k, text)} aria-label={`${label}: ${text.slice(0, 20)}`}>{copied === k ? '복사했어요' : label}</button>
  );
  const titles = meta ? (meta.titleOptions?.length ? meta.titleOptions : [meta.title]) : [];
  const tags = meta ? meta.hashtags.map((h) => `#${h}`).join(' ') : '';
  const description = meta ? `${meta.description}\n\n${tags}` : '';
  return (
    <section className="upload-info" aria-labelledby="upload-info-title">
      <div className="upload-info-head">
        <h2 id="upload-info-title">쇼츠 업로드 정보 추천</h2>
        <button type="button" className="ghost small" disabled={busy} onClick={() => void again()}>{busy ? '추천 받는 중…' : meta ? '다시 추천' : '추천 받기'}</button>
      </div>
      {!meta ? <p className="muted small">아직 추천이 없어요. 「추천 받기」를 눌러 주세요.</p> : <>
        <h3>제목</h3>
        <ul className="upload-info-titles">
          {titles.map((t, i) => (
            <li key={t}>
              <span>{t}</span>
              <small className="muted">{t.length}자</small>
              <Copy k={`t${i}`} text={t} />
            </li>
          ))}
        </ul>
        <h3>해시태그</h3>
        <div className="upload-info-row">
          <p className="upload-info-tags">{tags}</p>
          <Copy k="tags" text={tags} />
        </div>
        <h3>설명</h3>
        <div className="upload-info-row">
          <pre>{description}</pre>
          <Copy k="desc" text={description} />
        </div>
        <p className="muted small">쇼츠 화면에서는 제목이 짧을수록 잘리지 않고 보여요(40자 안쪽 권장).</p>
      </>}
      {error && <p className="error small" role="alert">{error}</p>}
    </section>
  );
};
