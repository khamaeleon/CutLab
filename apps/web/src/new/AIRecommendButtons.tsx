import React, { useEffect } from 'react';
import { EMOTIONS, PERSPECTIVES, targetLabel } from '@cutlab/core';
import type { AIProvider, AIProviderStatus, Suggestion } from '../api';
import { mmss } from '../api';

export const AI_PROVIDER_LABEL: Record<AIProvider, string> = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini',
};
const PROVIDERS: AIProvider[] = ['chatgpt', 'claude', 'gemini'];
const LAYOUT_LABEL: Record<string, string> = {
  bg: '배경', titleY: '제목 위치', titleColor: '제목 색', titleSize: '제목 크기',
  subtitleY: '자막 위치', subtitleColor: '자막 색', bottomY: '하단 제목 위치', focusX: '영상 포커스 X', focusY: '영상 포커스 Y',
};

export const AIRecommendButton: React.FC<{
  disabled?: boolean;
  loading?: boolean;
  onClick: () => void;
}> = ({ disabled = false, loading = false, onClick }) => (
  <button type="button" className="ai-recommend-trigger" onClick={onClick} disabled={disabled || loading}>
    {loading ? <><span className="spinner" aria-hidden="true" /> 추천 준비 중…</> : <>✦ AI 추천</>}
  </button>
);

export const AIRecommendModal: React.FC<{
  step: number | null;
  providers: AIProviderStatus | null;
  results: Partial<Record<AIProvider, Suggestion>>;
  errors: Partial<Record<AIProvider, string>>;
  loadingProvider: AIProvider | null;
  onSelect: (provider: AIProvider) => void;
  onRequest: (provider: AIProvider) => void;
  onClose: () => void;
}> = ({ step, providers, results, errors, loadingProvider, onSelect, onRequest, onClose }) => {
  useEffect(() => {
    if (step === null) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step, onClose]);
  if (step === null) return null;
  const stepName = ['소스', '구간', '작품 정보', '길이·스타일', '화면 구성', '확인'][step - 1] ?? '단계';
  const allReady = loadingProvider === null;
  return (
    <div className="ai-recommend-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="ai-recommend-dialog" role="dialog" aria-modal="true" aria-labelledby="ai-recommend-title">
        <header className="ai-recommend-dialog-head">
          <div>
            <strong id="ai-recommend-title">{stepName} AI 추천</strong>
            <p>추천을 요청할 AI 하나를 선택하세요. 선택한 AI만 호출됩니다.</p>
          </div>
          <button type="button" className="ai-modal-close" aria-label="닫기" onClick={onClose}>×</button>
        </header>
        <div className="ai-recommend-cards">
          {PROVIDERS.map((provider) => {
            const result = results[provider];
            const missingKey = providers !== null && !providers[provider];
            const loading = loadingProvider === provider;
            return (
              <article key={provider} className={`ai-recommend-card ${result ? 'has-result' : ''}`}>
                <div className="ai-card-title">
                  <h3>{AI_PROVIDER_LABEL[provider]}</h3>
                  {result ? <span className="ai-result-badge">추천 완료</span> : null}
                </div>
                {missingKey ? <p className="ai-provider-message">API 키가 설정되지 않아 사용할 수 없어요.</p> : null}
                {loading ? <p className="ai-provider-message"><span className="spinner" aria-hidden="true" /> 추천 내용을 분석하고 있어요…</p> : null}
                {!missingKey && !loading && !result && !errors[provider] ? <p className="ai-provider-message">이 AI를 선택해 추천을 요청하세요.</p> : null}
                {errors[provider] ? <div className="ai-provider-error" role="alert"><p>{errors[provider]}</p></div> : null}
                {result ? <RecommendationSummary step={step} suggestion={result} /> : null}
                {result ? (
                  <button type="button" className="primary ai-apply-button" onClick={() => onSelect(provider)} disabled={!allReady}>이 추천 적용</button>
                ) : (
                  <button type="button" className="primary ai-apply-button" onClick={() => onRequest(provider)} disabled={missingKey || !allReady}>
                    {errors[provider] ? '다시 요청' : '이 AI로 추천 요청'}
                  </button>
                )}
              </article>
            );
          })}
        </div>
        <footer className="ai-recommend-dialog-foot">
          <span>{allReady ? '요청할 AI를 선택하고, 결과를 확인한 뒤 적용하세요.' : `${AI_PROVIDER_LABEL[loadingProvider!]} 추천 요청 중…`}</span>
          <button type="button" className="ghost" onClick={onClose}>닫기</button>
        </footer>
      </section>
    </div>
  );
};

const RecommendationSummary: React.FC<{ step: number; suggestion: Suggestion }> = ({ step, suggestion }) => {
  if (step === 2) return (
    <div className="ai-recommend-summary">
      <strong>추천 클립 {suggestion.ranges?.length ?? 1}개</strong>
      <ol className="ai-recommend-ranges">
        {(suggestion.ranges?.length ? suggestion.ranges : [suggestion.range]).map((range, index) => (
          <li key={`${range.start}-${range.end}`}><span>클립 {index + 1}</span><b>{mmss(range.start)}–{mmss(range.end)}</b><small>{mmss(range.end - range.start)}</small></li>
        ))}
      </ol>
      <small>장면 흐름에 맞춰 여러 구간을 골랐어요. 적용 후에도 각 클립을 조정할 수 있습니다.</small>
    </div>
  );
  if (step === 3) return (
    <div className="ai-recommend-summary">
      <strong>{suggestion.work.title || suggestion.recognized?.title || '작품 정보'}</strong>
      {suggestion.work.year || suggestion.recognized?.year ? <p>{suggestion.work.year ?? suggestion.recognized?.year}</p> : null}
      {suggestion.work.director || suggestion.recognized?.director ? <p>감독·제작자: {suggestion.work.director ?? suggestion.recognized?.director}</p> : null}
      {suggestion.work.cast?.length || suggestion.recognized?.cast?.length ? <p>출연: {(suggestion.work.cast ?? suggestion.recognized?.cast ?? []).join(', ')}</p> : null}
      {suggestion.work.synopsis ? <small>{suggestion.work.synopsis}</small> : null}
      {suggestion.work.characters?.length ? <small>인물: {suggestion.work.characters.map((item) => item.name).join(', ')}</small> : null}
    </div>
  );
  if (step === 4) return (
    <div className="ai-recommend-summary">
      <strong>{targetLabel(suggestion.targetSec)} · {PERSPECTIVES[suggestion.style.perspective]?.label ?? '자동 시각'}</strong>
      <p>{suggestion.prompt || '해설 프롬프트 없음'}</p>
      <small>
        내레이션 {suggestion.style.narrationShare === 'auto' ? '자동' : `${Math.round(suggestion.style.narrationShare * 100)}%`}
        {' · '}{EMOTIONS[suggestion.style.emotion]?.label ?? '자동 감정'}
        {suggestion.style.voice ? ` · 성우 ${suggestion.style.voice}` : ''}
      </small>
    </div>
  );
  const format = suggestion.format === 'movie-message' ? '명작 메시지형' : '스토리형';
  const layoutItems = Object.entries(suggestion.layout).filter(([, value]) => value !== undefined && value !== null).slice(0, 5);
  return (
    <div className="ai-recommend-summary">
      <strong>{format}</strong>
      <p>영상 칸·제목·자막 배치를 장면에 맞춰 추천했어요.</p>
      {layoutItems.length ? <small>{layoutItems.map(([key, value]) => `${LAYOUT_LABEL[key] ?? key}: ${Array.isArray(value) ? value.join(', ') : String(value)}`).join(' · ')}</small> : null}
    </div>
  );
};
