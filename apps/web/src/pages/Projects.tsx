import React, { useEffect, useState } from 'react';
import { FORMATS } from '@cutlab/core';
import { api, STATUS_LABEL, type Project } from '../api';

export const Projects: React.FC<{ onOpen: (id: string) => void }> = ({ onOpen }) => {
  const [items, setItems] = useState<Project[] | null>(null);
  useEffect(() => {
    api.list().then(setItems).catch(() => setItems([]));
  }, []);
  if (!items) return <p className="muted">불러오는 중…</p>;
  if (!items.length) return <p className="muted">아직 만든 숏츠가 없어요.</p>;
  return (
    <table className="projects card">
      <thead>
        <tr>
          <th>날짜</th><th>작품</th><th>제목</th><th>포맷</th><th>상태</th><th>비용</th>
        </tr>
      </thead>
      <tbody>
        {items.map((p) => (
          <tr key={p.id} onClick={() => onOpen(p.id)}>
            <td>{new Date(p.createdAt).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })}</td>
            <td>{p.work.title || <span className="muted">(설정 중)</span>}</td>
            <td>{p.titles?.join(' ').replace(/[\[\]]/g, '') ?? '-'}</td>
            <td>{p.format ? FORMATS[p.format].label : '-'}</td>
            <td><span className={`status ${p.status}`}>{STATUS_LABEL[p.status]}</span></td>
            <td>{Math.round(p.costUsd * 1450).toLocaleString()}원</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
