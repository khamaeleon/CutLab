import React, { useEffect, useState } from 'react';
import type { Layout, LayoutTemplate } from '@cutlab/core';
import { api, type Reference } from '../api';

const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** 지금 화면 구성을 이름 붙여 저장하고, 저장한 구성을 한 번에 적용한다(설정에 저장). */
export const LayoutTemplates: React.FC<{ layout?: Layout; onApply: (l: Layout | undefined) => void; reference?: Reference; collapsed?: boolean }> = ({ collapsed, ...props }) => {
  const [open, setOpen] = useState(!collapsed);
  if (open) return <TemplateList {...props} />;
  return (
    <button type="button" className="ghost" onClick={() => setOpen(true)}>
      저장한 화면 구성 열기
    </button>
  );
};

const TemplateList: React.FC<{ layout?: Layout; onApply: (l: Layout | undefined) => void; reference?: Reference }> = ({ layout, onApply, reference }) => {
  const [list, setList] = useState<LayoutTemplate[] | null>(null);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    api.settings().then((s) => setList(s.layoutTemplates ?? [])).catch((e) => setMsg((e as Error).message));
  }, []);
  useEffect(() => {
    if (reference && !name) setName(reference.title.slice(0, 40));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference?.videoId]);
  const save = async (next: LayoutTemplate[]) => {
    setMsg('');
    try {
      setList((await api.saveSettings({ layoutTemplates: next })).layoutTemplates ?? []);
      return true;
    } catch (e) {
      setMsg((e as Error).message);
      return false;
    }
  };
  const add = async () => {
    const n = name.trim();
    if (!n) return setMsg('템플릿 이름을 적어 주세요');
    const t: LayoutTemplate = {
      id: newId(),
      name: n,
      layout: layout ?? {},
      ...(reference ? { source: { videoId: reference.videoId, title: reference.title, channel: reference.channel } } : {}),
    };
    if (await save([...(list ?? []), t])) setName('');
  };
  return (
    <div className="templates">
      {list?.length ? (
        <ul className="tpl-list" aria-label="저장한 화면 구성">
          {list.map((t) => (
            <li key={t.id}>
              <span>
                <strong>{t.name}</strong>
                {t.source ? <span className="muted small"> · 참고: {t.source.title}</span> : null}
              </span>
              <button type="button" aria-label={`${t.name} 적용`} onClick={() => onApply(Object.keys(t.layout).length ? { ...t.layout } : undefined)}>
                적용
              </button>
              <button type="button" className="ghost" aria-label={`${t.name} 삭제`} onClick={() => void save(list.filter((x) => x.id !== t.id))}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      ) : list ? (
        <p className="muted small">아직 저장한 화면 구성이 없어요.</p>
      ) : null}
      <div className="search">
        <input aria-label="템플릿 이름" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="예: 남색 배경 · 자막 위로" />
        <button type="button" onClick={() => void add()}>지금 구성 저장</button>
      </div>
      {msg ? <p className="error small" role="alert">{msg}</p> : null}
    </div>
  );
};
