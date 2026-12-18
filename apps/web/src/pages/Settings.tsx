import React, { useEffect, useRef, useState } from 'react';
import type { Settings as S } from '@cutlab/core';
import { useMe, QUOTA_NOTE } from '../me';
import { api, YT_CONNECT_URL, type YtStatus } from '../api';

export const Settings: React.FC = () => {
  const [s, setS] = useState<S | null>(null);
  const [yt, setYt] = useState<YtStatus | null>(null);
  const [msg, setMsg] = useState('');
  const [channelUrl, setChannelUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [iconVer, setIconVer] = useState(0);
  const [error, setError] = useState('');
  const me = useMe();
  const poll = useRef<ReturnType<typeof setInterval>>();
  useEffect(() => {
    api.settings().then(setS).catch((e) => setError(e.message));
    api.ytStatus().then(setYt).catch(() => setYt(null));
    return () => clearInterval(poll.current);
  }, []);
  if (!s) return error ? <p className="error">{error}</p> : <p className="muted">불러오는 중…</p>;
  const set = (patch: Partial<S>) => {
    setS({ ...s, ...patch });
    setMsg('');
  };
  const save = async () => {
    setError('');
    try {
      setS(await api.saveSettings({ ...s, watchFolders: (s.watchFolders ?? []).filter((x) => x.trim()) }));
      setMsg('저장했어요');
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const importChannel = async () => {
    setError(''); setMsg(''); setImporting(true);
    try {
      setS(await api.importChannel(channelUrl));
      setIconVer((v) => v + 1);
      setMsg('채널 정보를 가져와 저장했어요');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setImporting(false);
    }
  };
  const branding = s.branding ?? { intro: false, endCard: false };
  const connect = () => {
    window.open(YT_CONNECT_URL, 'cutlab-youtube', 'width=520,height=680');
    clearInterval(poll.current);
    poll.current = setInterval(async () => {
      const st = await api.ytStatus().catch(() => null);
      setYt(st);
      if (st?.connected) clearInterval(poll.current);
    }, 2000);
  };
  return (
    <div className="settings">
      <h1>설정</h1>
      <section className="card">
        <h3>채널</h3>
        <label className="field">
          <span>채널 이름 (댓글 카드·썸네일에 표시)</span>
          <input aria-label="채널 이름" value={s.channelName} maxLength={40} onChange={(e) => set({ channelName: e.target.value })} />
        </label>
      </section>
      <section className="card channel-branding">
        <h3>채널 오프닝·엔딩 카드 (바로 만들기)</h3>
        <p className="muted small">훅 뒤에 채널 필름 띠가 지나가고 왼쪽 위에 채널 배지가 남아요. 마지막 3초에는 좋아요·구독 엔딩 카드가 붙어요.</p>
        <div className="channel-import">
          <input aria-label="채널 주소" value={channelUrl} placeholder="https://www.youtube.com/channel/UC… 또는 @핸들" onChange={(e) => setChannelUrl(e.target.value)} />
          <button type="button" disabled={importing || !channelUrl.trim()} onClick={() => void importChannel()}>{importing ? '가져오는 중…' : '유튜브에서 가져오기'}</button>
        </div>
        <div className="channel-card">
          {s.channelIcon ? <img src={`/api/settings/channel-icon?v=${iconVer}`} alt="채널 로고" /> : <span className="channel-card-empty" aria-hidden="true" />}
          <div className="channel-card-fields">
            <label className="field"><span>채널 핸들</span><input aria-label="채널 핸들" value={s.channelHandle ?? ''} maxLength={31} placeholder="@cokview" onChange={(e) => set({ channelHandle: e.target.value })} /></label>
            <label className="field"><span>한 줄 소개</span><input aria-label="한 줄 소개" value={s.channelTagline ?? ''} maxLength={40} placeholder="명장면만 콕! 찾았습니다." onChange={(e) => set({ channelTagline: e.target.value })} /></label>
          </div>
        </div>
        <label className="check"><input type="checkbox" checked={branding.intro} onChange={(e) => set({ branding: { ...branding, intro: e.target.checked } })} /> 오프닝(훅 뒤 필름 띠 + 코너 배지)</label>
        <label className="check"><input type="checkbox" checked={branding.endCard} onChange={(e) => set({ branding: { ...branding, endCard: e.target.checked } })} /> 엔딩 카드(마지막 3초 좋아요·구독)</label>
      </section>
      <section className="card">
        <h3>업로드 시간 (한국 시간)</h3>
        <p className="muted small">예약 공개에서 “다음 빈 업로드 시간”을 고르면 이 중 가장 빠른 빈 시간에 올라가요.</p>
        <div className="slots">
          {s.uploadSlots.map((t, i) => (
            <span key={i} className="slot">
              <input
                aria-label={`업로드 시간 ${i + 1}`}
                type="time"
                value={t}
                onChange={(e) => set({ uploadSlots: s.uploadSlots.map((x, k) => (k === i ? e.target.value : x)) })}
              />
              <button type="button" className="ghost" aria-label={`업로드 시간 ${i + 1} 빼기`} disabled={s.uploadSlots.length <= 1} onClick={() => set({ uploadSlots: s.uploadSlots.filter((_, k) => k !== i) })}>
                ×
              </button>
            </span>
          ))}
          {s.uploadSlots.length < 6 ? (
            <button type="button" className="ghost" onClick={() => set({ uploadSlots: [...s.uploadSlots, '12:00'] })}>+ 시간 추가</button>
          ) : null}
        </div>
      </section>
      {me?.owner ? (
      <section className="card">
        <h3>영상 폴더</h3>
        <p className="muted small">새 숏츠 만들기 → “내 폴더”에 이 폴더들의 영상이 보여요. OBS 기본 저장 위치는 ~/Movies예요.</p>
        <div className="folders">
          {(s.watchFolders ?? []).map((p, i) => (
            <div key={i} className="row">
              <input
                aria-label={`영상 폴더 ${i + 1}`}
                value={p}
                placeholder="~/Movies"
                onChange={(e) => set({ watchFolders: s.watchFolders.map((x, k) => (k === i ? e.target.value : x)) })}
              />
              <button type="button" className="ghost" aria-label={`영상 폴더 ${i + 1} 빼기`} onClick={() => set({ watchFolders: s.watchFolders.filter((_, k) => k !== i) })}>
                ×
              </button>
            </div>
          ))}
          {(s.watchFolders ?? []).length < 10 ? (
            <button type="button" className="ghost" onClick={() => set({ watchFolders: [...(s.watchFolders ?? []), ''] })}>+ 폴더 추가</button>
          ) : null}
        </div>
      </section>
      ) : null}
      <section className="card">
        <h3>AI가 넣을 부가 요소 (새로 만드는 숏츠부터 적용)</h3>
        <label className="check">
          <input type="checkbox" aria-label="댓글 카드" checked={s.extras.commentCard} onChange={(e) => set({ extras: { ...s.extras, commentCard: e.target.checked } })} /> 댓글 카드
        </label>
        <label className="check">
          <input type="checkbox" aria-label="효과음" checked={s.extras.sfx} onChange={(e) => set({ extras: { ...s.extras, sfx: e.target.checked } })} /> 효과음
        </label>
        <label className="check">
          <input type="checkbox" aria-label="강조 효과" checked={s.extras.fx} onChange={(e) => set({ extras: { ...s.extras, fx: e.target.checked } })} /> 강조 효과·강조 자막
        </label>
      </section>
      {error ? <p className="error">{error}</p> : null}
      <div className="actions">
        <button type="button" className="primary" onClick={save}>설정 저장</button>
        {msg ? <span className="ok">{msg}</span> : null}
      </div>
      <section className="card">
        <h3>YouTube 연결</h3>
        {me?.shared ? <p className="muted small">{QUOTA_NOTE}</p> : null}
        {!yt ? (
          <p className="muted small">상태를 확인하지 못했어요.</p>
        ) : !yt.configured ? (
          <p className="small">
            .env에 <code>YT_CLIENT_ID</code>, <code>YT_CLIENT_SECRET</code>을 넣고 서버를 다시 켜 주세요. 만드는 방법은 README의 “YouTube 연결”에 있어요.
          </p>
        ) : yt.connected ? (
          <div className="row">
            <span className="ok">연결됨</span>
            <button type="button" className="ghost" onClick={async () => (await api.ytDisconnect(), setYt(await api.ytStatus()))}>연결 끊기</button>
          </div>
        ) : (
          <button type="button" className="primary" onClick={connect}>YouTube 채널 연결</button>
        )}
      </section>
    </div>
  );
};
