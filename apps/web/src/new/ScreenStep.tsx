import React from 'react';
import { layoutY, type FormatId, type Layout } from '@cutlab/core';
import { libraryFileUrl, type Clip, type LibraryItem } from '../api';
import { FocusPicker } from './FocusPicker';
import { LayoutMock } from './LayoutMock';
import { BackgroundPicker, TextColors, setLayout } from './ScreenControls';

/** 5단계 화면 구성: 위치(끌기), 배경색, 글자 색, 영상 포커스. 결과는 오른쪽 미리보기에 그대로 보인다. */
export const ScreenStep: React.FC<{
  format: FormatId;
  onFormat: (f: FormatId) => void;
  layout?: Layout;
  onChange: (l: Layout | undefined) => void;
  title: string;
  clips: Clip[];
  items: LibraryItem[];
}> = ({ format, onFormat, layout, onChange, title, clips, items }) => {
  const first = clips[0];
  const item = first && items.find((i) => i.id === first.libraryId);
  return (
    <section className="card screen-step">
      <h3>화면 구성</h3>
      <div className="pv-fmt" role="group" aria-label="구성할 형식">
        <button type="button" className={format === 'story-recap' ? 'on' : ''} onClick={() => onFormat('story-recap')}>스토리형</button>
        <button type="button" className={format === 'movie-message' ? 'on' : ''} onClick={() => onFormat('movie-message')}>명작 메시지형</button>
      </div>
      <p className="muted small">형식은 AI가 장면에 맞게 정해요. 옮긴 거리와 색은 두 형식에 똑같이 적용돼요.</p>
      <div className="screen-grid">
        <div>
          <LayoutMock format={format} layout={layout} onChange={onChange} title={[title || '제목 첫 줄', '[강조] 둘째 줄']} bottom={title} width={240} />
          <p className="muted small">글자와 영상을 위아래로 끌어요. 고른 뒤 ↑↓ 10px, Shift+↑↓ 50px.</p>
        </div>
        <div className="screen-controls">
          <div>
            <h4>배경색</h4>
            <BackgroundPicker format={format} layout={layout} onChange={onChange} />
          </div>
          <div>
            <h4>글자 색</h4>
            <TextColors format={format} layout={layout} onChange={onChange} />
          </div>
          <div>
            <h4>영상 포커스</h4>
            <p className="muted small">흰 창을 끌어 영상 칸에 보여 줄 부분을 골라요.</p>
            <FocusPicker
              label="영상 포커스"
              src={item?.status === 'ready' ? libraryFileUrl(item.id, 'preview.mp4') : undefined}
              time={first?.start}
              cw={item?.width || 1920}
              ch={item?.height || 1080}
              W={1080}
              H={layoutY(format, layout).videoH}
              focus={[layout?.focusX ?? 0.5, layout?.focusY ?? 0.5]}
              onChange={([x, y]) => onChange(setLayout(layout, { focusX: x, focusY: y }, { focusX: 0.5, focusY: 0.5 }))}
            />
          </div>
          <button type="button" className="ghost" aria-label="화면 구성 기본으로" disabled={!layout} onClick={() => onChange(undefined)}>
            기본으로 되돌리기
          </button>
        </div>
      </div>
    </section>
  );
};
