import React, { useState } from 'react';
import { api, fileUrl } from '../api';
import { useMe } from '../me';

/** 완성 영상 옆에 두는 CapCut용 내려받기: 자막 없는 영상 + SRT 자막. 없으면 만들기 버튼. */
export function CapcutExport({ id, title, ready, disabled, onExport }: {
  id: string;
  title: string;
  ready: boolean;
  disabled?: boolean;
  onExport: () => void;
}) {
  if (!ready) {
    return (
      <button type="button" onClick={onExport} disabled={disabled} title="자막을 넣지 않은 영상과 SRT 자막 파일을 만들어요. CapCut에서 영상을 넣고 자막 파일을 불러오면 이어서 편집할 수 있어요.">
        CapCut용 영상+SRT 만들기
      </button>
    );
  }
  return (
    <>
      <a className="button" href={fileUrl(id, 'output-clean.mp4')} download={`${title}-자막없음.mp4`}>CapCut용 영상</a>
      <a className="button" href={fileUrl(id, 'subtitles.srt')} download={`${title}.srt`}>자막(SRT)</a>
    </>
  );
}

/**
 * 타임라인을 CapCut 데스크톱 프로젝트로 바로 보낸다(렌더링 없이).
 * 만들면 CapCut 프로젝트 목록에 새 프로젝트가 생긴다. CapCut이 켜져 있으면 서버가 거절한다.
 */
export function CapcutDraftButton({ id, disabled, note }: { id: string; disabled?: boolean; note?: string }) {
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState('');
  const send = async () => {
    setBusy(true); setError(''); setDone(''); setNotes([]);
    try { const r = await api.capcutDraft(id); setDone(r.name); setNotes(r.notes ?? []); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  // 주인 전용: 친구 화면, 그리고 불러오기 전에는 그리지 않는다.
  if (!me?.owner) return null;
  return (
    <span className="capcut-draft">
      <button type="button" onClick={() => void send()} disabled={disabled || busy} title={note ?? '영상·자막·제목·내레이션·배경음악과 채널 배지·오프닝 띠·전환 효과·엔딩 카드까지 CapCut 프로젝트로 만들어요. CapCut을 종료한 상태에서 눌러 주세요.'}>
        {busy ? 'CapCut 프로젝트 만드는 중…' : 'CapCut 프로젝트로 보내기'}
      </button>
      {done && <span className="capcut-draft-msg" role="status">CapCut을 열면 「{done}」 프로젝트가 있어요</span>}
      {notes.map((n) => <span key={n} className="capcut-draft-msg" role="status">{n}</span>)}
      {error && <span className="capcut-draft-msg error" role="alert">{error}</span>}
    </span>
  );
}
