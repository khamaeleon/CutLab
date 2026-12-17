import React from 'react';
import type { FormatId, Layout } from '@cutlab/core';
import { BackgroundPicker, TextColors, TextTypography } from './ScreenControls';

/**
 * 화면 구성 설정(5단계와 편집기 텍스트 탭이 함께 쓴다): 배경색 · 글자 색 · 글꼴·크기 · 영상 포커스 · 기본값으로.
 * focus에는 영상 포커스 칸 내용을 넣는다(5단계는 전체 포커스, 편집기는 구간별 포커스까지).
 * compact면 한 줄에 한 카드씩(좁은 편집기 칸). focus가 없으면 그 카드는 숨긴다.
 */
export const ScreenSettings: React.FC<{
  format: FormatId;
  layout?: Layout;
  onChange: (l: Layout | undefined) => void;
  focus?: React.ReactNode;
  compact?: boolean;
  disabled?: boolean;
}> = ({ format, layout, onChange, focus, compact, disabled }) => (
  <div className={`screen-controls ${compact ? 'compact' : ''}`}>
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
    {focus ? <div className="screen-focus-group">
      <h4>영상 포커스</h4>
      <p className="muted small">흰 창을 끌어 영상 칸에 보여 줄 부분을 골라요.</p>
      {focus}
    </div> : null}
    <div className="screen-reset-group">
      <button type="button" className="ghost" aria-label="화면 구성 기본으로" disabled={disabled || !layout} onClick={() => onChange(undefined)}>
        기본값으로 되돌리기
      </button>
    </div>
  </div>
);
