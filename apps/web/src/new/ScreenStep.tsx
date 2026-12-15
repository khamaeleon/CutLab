import React, { useEffect, useRef, useState } from 'react';
import { layoutY, type FormatId, type Layout } from '@cutlab/core';
import { libraryFileUrl, type Clip, type LibraryItem, type Reference } from '../api';
import { AIRecommendButton } from './AIRecommendButtons';
import { FocusPicker } from './FocusPicker';
import { LayoutMock } from './LayoutMock';
import { BackgroundPicker, TextColors, TextTypography, setLayout } from './ScreenControls';

/** 5단계 화면 구성: 미리보기와 스타일 설정을 나란히 보여 준다. */
export const ScreenStep: React.FC<{
  format: FormatId;
  layout?: Layout;
  onChange: (l: Layout | undefined) => void;
  title: string;
  clips: Clip[];
  items: LibraryItem[];
  reference?: Reference;
  onRecommend?: () => void;
  recommendBusy?: boolean;
}> = ({ format, layout, onChange, title, clips, items, reference, onRecommend, recommendBusy }) => {
  // 미리보기 칸에 들어가는 만큼 휴대폰 화면을 키운다(9:16, 최소 180px · 최대 280px 폭).
  const box = useRef<HTMLDivElement>(null);
  const [mockW, setMockW] = useState(200);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const fit = () => setMockW(Math.max(180, Math.min(280, Math.floor(Math.min(el.clientWidth - 16, ((el.clientHeight - 12) * 9) / 16)))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const first = clips[0];
  const item = first && items.find((i) => i.id === first.libraryId);
  return (
    <section className="card screen-step">
      <div className="wizard-stage-head screen-stage-head">
        <div>
          <h3>화면 구성</h3>
          <p className="muted small">제목과 자막, 영상 구도를 미리 보며 원하는 스타일로 조정하세요.</p>
        </div>
        {onRecommend ? (
          <AIRecommendButton loading={recommendBusy} onClick={onRecommend} />
        ) : null}
      </div>
      <div className="screen-grid">
        <div className="screen-preview-pane">
          <h4>미리보기</h4>
          <div className="screen-preview-box" ref={box}>
            <LayoutMock format={format} layout={layout} onChange={onChange} title={[title || '제목 첫 줄', '[강조] 둘째 줄']} bottom={title} width={mockW} />
          </div>
          <p className="screen-preview-hint">요소를 끌어 위치를 조정할 수 있어요. 키보드는 ↑↓ 10px, Shift+↑↓ 50px 단위로 움직여요.</p>
        </div>
        <div className="screen-settings-pane">
          <div className="screen-settings-heading">
            <h4>화면 스타일 설정</h4>
            <p className="muted small">색상과 글자 스타일은 각 요소별로 바꿀 수 있어요.</p>
          </div>
          <div className="screen-controls">
          <div className="screen-bg-group">
            <h4>배경색</h4>
            <BackgroundPicker format={format} layout={layout} onChange={onChange} />
          </div>
          <div className="screen-text-group">
            <h4>글자 색</h4>
            <TextColors format={format} layout={layout} onChange={onChange} typography={false} />
          </div>
          <div className="screen-text-group screen-type-group">
            <h4>글꼴·크기</h4>
            <TextTypography format={format} layout={layout} onChange={onChange} />
          </div>
          <div className="screen-focus-group">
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
              width={180}
              onChange={([x, y]) => onChange(setLayout(layout, { focusX: x, focusY: y }, { focusX: 0.5, focusY: 0.5 }))}
            />
          </div>

          <div className="screen-reset-group">
            <button type="button" className="ghost" aria-label="화면 구성 기본으로" disabled={!layout} onClick={() => onChange(undefined)}>
              기본값으로 되돌리기
            </button>
          </div>
          </div>
        </div>
      </div>
    </section>
  );
};
