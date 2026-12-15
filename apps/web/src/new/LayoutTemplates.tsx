import React, { useEffect, useState } from 'react';
import type { Layout, LayoutTemplate } from '@cutlab/core';
import { api, type Reference } from '../api';

const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type Props = { layout?: Layout; onApply: (l: Layout | undefined) => void; reference?: Reference };

/** 편집기용: 처음엔 접어 두고 눌렀을 때 불러온다(편집기 테스트의 fetch 순서 때문에 지연 로딩). */
export const LayoutTemplates: React.FC<Props & { collapsed?: boolean }> = ({ collapsed, ...props }) => {
  const [open, setOpen] = useState(!collapsed);
  if (open) return <TemplatePicker {...props} />;
  return (
    <button type="button" className="ghost" onClick={() => setOpen(true)}>
      저장한 화면 구성 열기
    </button>
  );
};

/** 5단계 맨 위 "템플릿 선택" 카드 */
export const TemplateCard: React.FC<Props> = (props) => (
  <section className="card template-card" aria-label="템플릿 선택">
    <h3>템플릿 선택</h3>
    <TemplatePicker {...props} />
  </section>
);

/** 저장한 화면 구성을 선택 상자로 골라 바로 적용하고, 지금 구성을 이름 붙여 저장한다(설정에 저장). */
const TemplatePicker: React.FC<Props> = ({ layout, onApply, reference }) => {
  const [list, setList] = useState<LayoutTemplate[] | null>(null);
  const [picked, setPicked] = useState('');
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
  const choose = (id: string) => {
    setPicked(id);
    const t = list?.find((x) => x.id === id);
    if (t) onApply(Object.keys(t.layout).length ? { ...t.layout } : undefined);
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
    if (await save([...(list ?? []), t])) {
      setName('');
      setPicked(t.id);
    }
  };
  const current = list?.find((x) => x.id === picked);
  return (
    <div className="templates">
      {list?.length ? (
        <div className="tpl-pick">
          <select aria-label="저장한 화면 구성" value={picked} onChange={(e) => choose(e.target.value)}>
            <option value="">템플릿을 골라 주세요 ({list.length}개)</option>
            {list.map((t) => (
              <option key={t.id} value={t.id}>{t.name}{t.source ? ` · 참고: ${t.source.title}` : ''}</option>
            ))}
          </select>
          <button
            type="button"
            className="ghost"
            aria-label={current ? `${current.name} 삭제` : '템플릿 삭제'}
            disabled={!current}
            onClick={() => current && window.confirm(`“${current.name}” 템플릿을 지울까요? 되돌릴 수 없어요.`) && void save(list.filter((x) => x.id !== current.id)).then((ok) => ok && setPicked(''))}
          >
            삭제
          </button>
        </div>
      ) : list ? (
        <p className="muted small">아직 저장한 템플릿이 없어요. 화면을 꾸민 뒤 이름을 붙여 저장해 두면 다음부터 바로 고를 수 있어요.</p>
      ) : null}
      <div className="search">
        <input aria-label="템플릿 이름" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="예: 남색 배경 · 자막 위로" />
        <button type="button" onClick={() => void add()}>지금 구성 저장</button>
      </div>
      {msg ? <p className="error small" role="alert">{msg}</p> : null}
    </div>
  );
};
