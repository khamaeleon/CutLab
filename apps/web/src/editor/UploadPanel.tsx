import React, { useEffect, useRef, useState } from 'react';
import { useMe, QUOTA_NOTE } from '../me';
import { api, YT_CONNECT_URL, type Attribution, type Metadata, type QaReport, type UploadBody, type UploadRecord, type YtStatus } from '../api';

const fmt = (iso: string) => new Date(iso).toLocaleString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** YouTube 업로드: 연결 확인 → 제목·설명·공개 방식 → 올리기. 열 때만 서버에 묻는다. */
export const UploadPanel: React.FC<{ id: string; metadata?: Metadata | null; sources?: Attribution[]; upload?: UploadRecord; qa?: QaReport | null; onDone: () => void }> = ({
  id, metadata, sources = [], upload, qa, onDone,
}) => {
  const me = useMe();
  const qaWarnings = (qa?.issues ?? []).filter((i) => i.severity === 'warn').length;
  const [slot, setSlot] = useState<string | null | undefined>(undefined);
  const wikimedia = sources.some((s) => /wikimedia/i.test(s.sourceName));
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<YtStatus | null>(null);
  const [title, setTitle] = useState(metadata?.title ?? '');
  const [description, setDescription] = useState(() =>
    [metadata?.description ?? '', (metadata?.hashtags ?? []).map((h) => `#${h}`).join(' ')].filter(Boolean).join('\n\n'),
  );
  const [tags, setTags] = useState((metadata?.hashtags ?? []).join(', '));
  const [privacy, setPrivacy] = useState<UploadBody['privacy']>(wikimedia ? 'private' : 'public');
  const [nextSlot, setNextSlot] = useState(true);
  const [when, setWhen] = useState('');
  const [synthetic, setSynthetic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const poll = useRef<ReturnType<typeof setInterval>>();
  useEffect(() => () => clearInterval(poll.current), []);

  if (upload) {
    return (
      <section className="card upload">
        <h3>YouTube</h3>
        <p>
          {upload.privacy === 'scheduled' && upload.publishAt ? `${fmt(upload.publishAt)} 공개 예약됨 · ` : upload.privacy === 'private' ? '비공개로 올림 · ' : '공개로 올림 · '}
          <a href={upload.url} target="_blank" rel="noreferrer">{upload.url}</a>
        </p>
        {upload.thumbnailError ? <p className="muted small">썸네일은 설정하지 못했어요({upload.thumbnailError}). YouTube 스튜디오에서 직접 바꿀 수 있어요.</p> : null}
      </section>
    );
  }

  const check = async () => {
    const s = await api.ytStatus().catch(() => null);
    setStatus(s);
    return s;
  };
  const connect = () => {
    window.open(YT_CONNECT_URL, 'cutlab-youtube', 'width=520,height=680');
    clearInterval(poll.current);
    poll.current = setInterval(async () => {
      const s = await check();
      if (s?.connected) clearInterval(poll.current);
    }, 2000);
  };
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const body: UploadBody = {
        privacy,
        title: title.trim(),
        description: description.trim(),
        tags: tags.split(',').map((x) => x.trim().replace(/^#/, '')).filter(Boolean),
        synthetic,
        ...(privacy === 'scheduled' && (nextSlot ? { nextSlot: true } : { publishAt: new Date(when).toISOString() })),
      };
      await api.upload(id, body);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  if (!open) {
    return (
      <section className="card upload">
        <div className="row">
          <button type="button" onClick={async () => (setOpen(true), check())}>YouTube에 올리기</button>
          {qaWarnings ? <span className="warn-text small">검수 경고 {qaWarnings}개</span> : null}
        </div>
      </section>
    );
  }
  return (
    <section className="card upload">
      <h3>YouTube에 올리기</h3>
      {me?.shared ? <p className="muted small">{QUOTA_NOTE}</p> : null}
      {qaWarnings ? <p className="warn-text small">자동 검수 경고가 {qaWarnings}개 있어요. 위의 “자동 검수”를 확인한 뒤 올리세요.</p> : null}
      {!status ? (
        <p className="muted small">연결 상태를 확인하는 중…</p>
      ) : !status.configured ? (
        <p className="error small">.env에 YT_CLIENT_ID, YT_CLIENT_SECRET을 넣고 서버를 다시 켜 주세요. 방법은 README의 “YouTube 연결”에 있어요.</p>
      ) : !status.connected ? (
        <div className="row">
          <button type="button" className="primary" onClick={connect}>YouTube 채널 연결</button>
          <span className="muted small">새 창에서 구글 계정으로 허용하면 자동으로 이어져요</span>
        </div>
      ) : (
        <>
          <label className="field">
            <span>제목 (100자 이내)</span>
            <input aria-label="유튜브 제목" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field">
            <span>설명</span>
            <textarea aria-label="유튜브 설명" rows={6} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="field">
            <span>태그 (쉼표로 구분)</span>
            <input aria-label="유튜브 태그" value={tags} onChange={(e) => setTags(e.target.value)} />
          </label>
          <fieldset className="privacy">
            <legend>공개 방식</legend>
            <label><input type="radio" name="privacy" aria-label="공개" checked={privacy === 'public'} onChange={() => setPrivacy('public')} /> 공개</label>
            <label><input type="radio" name="privacy" aria-label="비공개" checked={privacy === 'private'} onChange={() => setPrivacy('private')} /> 비공개</label>
            <label>
              <input
                type="radio"
                name="privacy"
                aria-label="예약 공개"
                checked={privacy === 'scheduled'}
                onChange={() => {
                  setPrivacy('scheduled');
                  if (slot === undefined) api.nextSlot().then((r) => setSlot(r.at)).catch(() => setSlot(null));
                }}
              />{' '}
              예약 공개
            </label>
          </fieldset>
          {wikimedia ? <p className="muted small">위키미디어 자료는 라이선스 표기를 확인할 수 있게 기본이 비공개예요. 설명란 출처를 확인한 뒤 공개로 바꾸세요.</p> : null}
          {privacy === 'scheduled' ? (
            <div className="row">
              <label className="check">
                <input type="checkbox" checked={nextSlot} onChange={(e) => setNextSlot(e.target.checked)} /> 다음 빈 업로드 시간에
                {nextSlot && slot ? <strong> ({fmt(slot)})</strong> : nextSlot && slot === null ? <span className="muted"> (빈 시간 없음)</span> : null}
              </label>
              {!nextSlot ? <input aria-label="예약 시각" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /> : null}
            </div>
          ) : null}
          <label className="check">
            <input type="checkbox" checked={synthetic} onChange={(e) => setSynthetic(e.target.checked)} /> 실제처럼 보이는 AI 합성 장면이 있어요 (YouTube “변경되거나 합성된 콘텐츠” 표시)
          </label>
          <p className="muted small">AI 음성 내레이션만 쓴 경우는 보통 표시하지 않아도 돼요. 하루 업로드는 약 6편까지예요.</p>
          {error ? <p className="error small">{error}</p> : null}
          <div className="row">
            <button type="button" className="primary" disabled={busy || !title.trim() || (privacy === 'scheduled' && !nextSlot && !when)} onClick={submit}>
              {busy ? '올리는 중…' : '올리기'}
            </button>
            <button type="button" className="ghost" onClick={() => setOpen(false)}>닫기</button>
          </div>
        </>
      )}
    </section>
  );
};
