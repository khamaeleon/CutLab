import React from 'react';
import type { Attribution, Metadata } from '../api';

const copy = (s: string) => navigator.clipboard?.writeText(s);

export const MetadataPanel: React.FC<{ metadata?: Metadata | null; sources?: Attribution[] }> = ({ metadata, sources = [] }) => {
  const noCreator = sources.filter((s) => !s.creator?.trim());
  const warning = noCreator.length ? (
    <p className="error small">
      ⚠ 출처 「{noCreator.map((s) => s.title).join('」, 「')}」의 원작자(감독·제작사)가 비어 있어요. 업로드 전에 설명란의 출처에 직접 적어 주세요.
    </p>
  ) : null;
  if (!metadata) return warning;
  const tags = metadata.hashtags.map((h) => `#${h}`).join(' ');
  return (
    <section className="card meta">
      <h3>업로드 정보</h3>
      {warning}
      <div className="meta-row">
        <strong>제목</strong>
        <span>{metadata.title}</span>
        <button type="button" className="ghost" onClick={() => copy(metadata.title)}>복사</button>
      </div>
      <div className="meta-row">
        <strong>설명</strong>
        <pre>{`${metadata.description}\n\n${tags}`}</pre>
        <button type="button" className="ghost" onClick={() => copy(`${metadata.description}\n\n${tags}`)}>복사</button>
      </div>
    </section>
  );
};
