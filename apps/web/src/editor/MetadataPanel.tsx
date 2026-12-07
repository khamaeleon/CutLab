import React from 'react';
import type { Metadata } from '../api';

const copy = (s: string) => navigator.clipboard?.writeText(s);

export const MetadataPanel: React.FC<{ metadata?: Metadata | null }> = ({ metadata }) => {
  if (!metadata) return null;
  const tags = metadata.hashtags.map((h) => `#${h}`).join(' ');
  return (
    <section className="card meta">
      <h3>업로드 정보</h3>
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
