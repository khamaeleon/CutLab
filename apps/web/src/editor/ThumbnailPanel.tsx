import React, { useEffect, useState } from 'react';
import type { Timeline } from '@cutlab/core';
import { api, fileUrl } from '../api';

/** 장면 한 장 + 2줄 문구 썸네일. AI 다듬기는 선택(이미지 1장 약 90원). */
export const ThumbnailPanel: React.FC<{
  id: string; t: Timeline; has: boolean; disabled?: boolean; sourceTimeNow: () => number | null; onDone: () => void;
}> = ({ id, t, has, disabled, sourceTimeNow, onDone }) => {
  const [frameTime, setFrameTime] = useState(t.thumbnail?.frameTime ?? t.source.duration / 2);
  const [text, setText] = useState<[string, string]>(t.thumbnail?.text ?? t.title);
  const [ai, setAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [ver, setVer] = useState(() => Date.now());
  useEffect(() => {
    if (t.thumbnail) {
      setFrameTime(t.thumbnail.frameTime);
      setText(t.thumbnail.text);
    }
  }, [t.thumbnail]);
  const make = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await api.thumbnail(id, { frameTime, text, ai });
      setMsg(r.warning ?? '썸네일을 만들었어요');
      setVer(Date.now());
      onDone();
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <section className="card thumb">
      <h3>썸네일</h3>
      <div className="thumb-body">
        {has ? <img src={`${fileUrl(id, 'thumbnail.png')}?v=${ver}`} alt="썸네일 미리보기" className="thumb-img" /> : <div className="thumb-img empty">아직 없어요</div>}
        <div className="thumb-form">
          <label className="field">
            <span>문구 1줄</span>
            <input aria-label="썸네일 1줄" value={text[0]} maxLength={30} onChange={(e) => setText([e.target.value, text[1]])} />
          </label>
          <label className="field">
            <span>문구 2줄 ([강조])</span>
            <input aria-label="썸네일 2줄" value={text[1]} maxLength={30} onChange={(e) => setText([text[0], e.target.value])} />
          </label>
          <div className="row">
            <label className="field narrow">
              <span>원본 장면(초)</span>
              <input aria-label="썸네일 장면" type="number" min={0} max={t.source.duration} step={0.1} value={Math.round(frameTime * 10) / 10} onChange={(e) => setFrameTime(Number(e.target.value) || 0)} />
            </label>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const s = sourceTimeNow();
                if (s !== null) setFrameTime(s);
              }}
            >
              지금 화면으로
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} /> AI로 장면 다듬기 (약 90원)
          </label>
          <button type="button" disabled={disabled || busy || !text[0].trim() || !text[1].trim()} onClick={make}>
            {busy ? '만드는 중…' : has ? '썸네일 다시 만들기' : '썸네일 만들기'}
          </button>
          {msg ? <p className="muted small">{msg}</p> : null}
        </div>
      </div>
    </section>
  );
};
