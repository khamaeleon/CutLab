import React from 'react';
import { fileUrl } from '../api';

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
