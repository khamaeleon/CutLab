import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_STYLE, EMOTIONS, PERSPECTIVES, TARGETS, estimateCost, targetLabel, type Style, type TargetSec, type WorkInfo } from '@cutlab/core';
import { api, mmss, STATUS_LABEL, type AIProvider, type AIProviderStatus, type Clip, type LibraryItem, type Project, type Reference, type Suggestion, type TmdbSearchResult, type VoiceOptions } from '../api';
import { ClipList } from '../new/ClipList';
import { WorkCheck } from '../new/WorkCheck';
import { ReferencePicker } from '../new/ReferencePicker';
import { SourcePicker } from '../new/SourcePicker';
import { useAutoUse } from '../new/autoUse';
import { StylePanel } from '../new/StylePanel';
import { PreviewPlayer } from '../new/WizardPreview';
import { ScreenStep } from '../new/ScreenStep';
import { AIRecommendButton, AIRecommendModal } from '../new/AIRecommendButtons';
import type { FormatId } from '@cutlab/core';

const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const characters = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(':');
      return i < 0 ? { name: l, note: '' } : { name: l.slice(0, i).trim(), note: l.slice(i + 1).trim() };
    });

/** 서버 validateClips와 같은 규칙(화면에서 먼저 알려 주기용). */
function selectionProblem(clips: Clip[], items: LibraryItem[], target: number): string | null {
  if (!clips.length) return '사용할 클립을 하나 이상 골라 주세요';
  let total = 0;
  for (const c of clips) {
    const it = items.find((x) => x.id === c.libraryId);
    if (!it) return '라이브러리에서 클립을 찾을 수 없어요';
    if (!(c.end > c.start)) return `구간의 끝이 시작보다 앞이에요 (${it.title})`;
    if (c.start < 0 || c.end > it.duration + 0.5) return `구간이 영상 길이를 벗어났어요 (${it.title})`;
    total += c.end - c.start;
  }
  if (total < 10) return '선택한 구간이 너무 짧아요. 10초 이상 골라 주세요';
  if (total > 600) return `선택한 구간이 10분을 넘어요 (${mmss(total)}). 구간을 줄여 주세요`;
  const need = Math.ceil(target * 0.8);
  if (total < need) return `선택한 구간(${mmss(total)})이 목표 길이(${targetLabel(target)})보다 너무 짧아요. ${need}초 이상 고르거나 더 짧은 길이를 골라 주세요`;
  return null;
}

type Form = { title: string; year: string; director: string; cast: string; platforms: string; characters: string; synopsis: string; prompt: string };
type Key = keyof Form | 'target' | 'perspective' | 'narrationShare' | 'emotion' | 'voice' | 'range' | 'format' | 'layout';
const EMPTY: Form = { title: '', year: '', director: '', cast: '', platforms: '', characters: '', synopsis: '', prompt: '' };
const STEPS = ['소스', '구간', '작품 정보', '길이·스타일', '화면 구성', '확인'];
const PREPARING = ['uploaded', 'preprocessing', 'transcribing', 'suggesting'];

export const NewProject: React.FC<{ onCreated: (id: string, editorFirst?: boolean) => void; draftId?: string; editorFirst?: boolean }> = ({ onCreated, draftId, editorFirst = false }) => {
  const [step, setStepState] = useState(draftId ? 3 : 1);
  const stepRef = useRef(step);
  const setStep = (next: number) => {
    stepRef.current = next;
    setStepState(next);
  };
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [reference, setReference] = useState<Reference | undefined>();
  const [options, setOptions] = useState<VoiceOptions | null>(null);
  const [target, setTarget] = useState<TargetSec>(60);
  const [previewFormat, setPreviewFormat] = useState<FormatId>('story-recap');
  const [style, setStyle] = useState<Style>(DEFAULT_STYLE);
  const [f, setF] = useState<Form>(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [silenceCutBusy, setSilenceCutBusy] = useState(false);
  const [silenceCutKey, setSilenceCutKey] = useState('');
  const [recommendBusyStep, setRecommendBusyStep] = useState<number | null>(null);
  const [recommendProvider, setRecommendProvider] = useState<AIProvider | null>(null);
  const [recommendDialogStep, setRecommendDialogStep] = useState<2 | 3 | 4 | 5 | null>(null);
  const [recommendResults, setRecommendResults] = useState<Partial<Record<AIProvider, Suggestion>>>({});
  const [recommendErrors, setRecommendErrors] = useState<Partial<Record<AIProvider, string>>>({});
  const [aiProviders, setAiProviders] = useState<AIProviderStatus | null>(null);
  const [tmdbQuery, setTmdbQuery] = useState('');
  const [tmdbConfigured, setTmdbConfigured] = useState<boolean | null>(null);
  const [tmdbResults, setTmdbResults] = useState<TmdbSearchResult[]>([]);
  const [tmdbBusy, setTmdbBusy] = useState(false);
  const [tmdbSelecting, setTmdbSelecting] = useState<number | null>(null);
  const [tmdbError, setTmdbError] = useState('');
  // 준비(이어붙이기·대사 인식) 상태
  const [prepared, setPrepared] = useState<{ id: string; key: string } | null>(draftId ? { id: draftId, key: '' } : null);
  const [project, setProject] = useState<Project | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  // AI가 채운 칸 / 사용자가 고친 칸
  const [ai, setAi] = useState<Set<Key>>(new Set());
  const touched = useRef<Set<Key>>(new Set());
  const aiRef = useRef<Set<Key>>(new Set());
  aiRef.current = ai;
  const draftLoaded = useRef(false);
  const [pollNonce, setPollNonce] = useState(0);

  const refresh = useCallback(() => api.library().then(setItems).catch(() => undefined), []);
  useEffect(() => {
    void refresh();
    api.voices().then(setOptions).catch(() => undefined);
    api.aiProviders().then(setAiProviders).catch(() => undefined);
    api.tmdbStatus().then(({ configured }) => setTmdbConfigured(configured)).catch(() => setTmdbConfigured(false));
  }, [refresh]);
  const pending = items.some((i) => i.status === 'downloading' || i.status === 'processing');
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [pending, refresh]);

  const touch = (k: Key) => {
    touched.current.add(k);
    setAi((s) => {
      if (!s.has(k)) return s;
      const n = new Set(s);
      n.delete(k);
      return n;
    });
  };

  /** 추천 버튼을 누른 단계의 값만 채운다. */
  const applySuggestion = (s: Suggestion, targetStep: number) => {
    const mark = (keys: Key[]) => {
      keys.forEach((k) => touched.current.delete(k));
      setAi((cur) => new Set([...cur, ...keys]));
    };
    if (targetStep === 2) {
      const ranges = s.ranges?.length ? s.ranges : [s.range];
      const selected = ranges.flatMap((range) => {
        let offset = 0;
        return clips.flatMap((clip) => {
          const duration = clip.end - clip.start;
          const origin = offset;
          const from = Math.max(range.start, origin);
          const to = Math.min(range.end, origin + duration);
          offset += duration;
          if (to - from < 0.5) return [];
          return [{
            ...clip,
            start: Math.round((clip.start + from - origin) * 10) / 10,
            end: Math.round((clip.start + to - origin) * 10) / 10,
          }];
        });
      });
      if (!selected.length) throw new Error('AI가 쓸 구간을 고르지 못했어요. 클립을 직접 조정해 주세요.');
      setClips(selected); // 기존 목록을 추천 구간에 해당하는 클립들로 교체한다.
      mark(['range']);
      return;
    }
    if (targetStep === 3) {
      const patch: Partial<Form> = {
        ...(s.work.title && { title: s.work.title }),
        ...(s.work.year && { year: s.work.year }),
        ...(s.work.director && { director: s.work.director }),
        ...(s.work.cast?.length && { cast: s.work.cast.join(', ') }),
        ...(s.work.characters?.length && { characters: s.work.characters.map((c) => (c.note ? `${c.name}: ${c.note}` : c.name)).join('\n') }),
        ...(s.work.synopsis && { synopsis: s.work.synopsis }),
      };
      setF((cur) => ({ ...cur, ...patch }));
      mark(Object.keys(patch) as Key[]);
      return;
    }
    if (targetStep === 4) {
      setF((cur) => ({ ...cur, prompt: s.prompt }));
      setTarget(s.targetSec as TargetSec);
      setStyle((cur) => ({ ...cur, ...s.style }));
      mark(['prompt', 'target', 'perspective', 'narrationShare', 'emotion', 'voice']);
      return;
    }
    if (targetStep === 5) {
      setPreviewFormat(s.format);
      setStyle((cur) => ({ ...cur, layout: Object.keys(s.layout).length ? s.layout : undefined }));
      mark(['format', 'layout']);
    }
  };

  // 준비가 끝날 때까지 상태를 묻고, 끝나면 추천을 채운다.
  useEffect(() => {
    if (!prepared) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const d = await api.get(prepared.id);
        if (stop) return;
        setProject(d.project);
        if (draftId && !draftLoaded.current) {
          // 이어 하기: 저장된 구간·참고를 한 번만 불러오고, 그 상태를 "준비된 상태"로 기억한다
          draftLoaded.current = true;
          const pc = d.project.clips ?? [];
          setClips(pc);
          setReference(d.project.reference);
          setPrepared({ id: prepared.id, key: JSON.stringify({ clips: pc, ref: d.project.reference?.videoId }) });
        }
        if (d.suggestion) {
          setSuggestion(d.suggestion);
        }
        if (PREPARING.includes(d.project.status)) timer = setTimeout(poll, 800);
      } catch (e) {
        if (!stop) setError((e as Error).message);
      }
    };
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [prepared?.id, pollNonce]);

  const use = (it: LibraryItem) => {
    setClips((c) => [...c, { libraryId: it.id, start: 0, end: Math.round(Math.min(it.duration, 120) * 10) / 10 }]);
  };

  const pick = useAutoUse(items, use);
  const [scene, setScene] = useState<string | undefined>();

  const total = clips.reduce((s, c) => s + Math.max(0, c.end - c.start), 0);
  const clipProblem = selectionProblem(clips, items, 60);
  const clipsPreviewReady = clips.length > 0 && clips.every((clip) => {
    const item = items.find((entry) => entry.id === clip.libraryId);
    return item?.status === 'ready' && !!item.file && item.duration > 0;
  });
  const targetProblem = selectionProblem(clips, items, target);
  const currentSourceKey = JSON.stringify({ clips, ref: reference?.videoId });
  const currentSourceKeyRef = useRef(currentSourceKey);
  currentSourceKeyRef.current = currentSourceKey;
  const cost = useMemo(
    () => estimateCost({ usedSec: total, targetSec: target, share: style.narrationMode === 'caption' ? 0 : style.narrationShare === 'auto' ? 0.65 : style.narrationShare, model: 'gpt-5.4-mini' }),
    [total, target, style.narrationShare, style.narrationMode],
  );
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    touch(k);
    setF({ ...f, [k]: e.target.value });
  };
  const preparing = !!project && PREPARING.includes(project.status);
  const prepareFailed = project?.status === 'error';

  /** 대사 인식용으로 영상을 준비한다. 입력값은 자동으로 채우지 않는다. */
  const startPrepare = async (advance = true): Promise<string | undefined> => {
    const key = currentSourceKey;
    if (prepared && prepared.key === key) {
      if (advance && stepRef.current === 2) setStep(3);
      return prepared.id;
    }
    setBusy(true);
    setError('');
    try {
      const p = await api.prepare({ clips, reference });
      const acceptedClips = p.clips?.length ? p.clips : clips;
      const acceptedKey = JSON.stringify({ clips: acceptedClips, ref: reference?.videoId });
      setClips(acceptedClips);
      currentSourceKeyRef.current = acceptedKey;
      // 이전 준비에서 AI가 채운(사용자가 안 고친) 값은 새 영상과 맞지 않으니 비운다
      const stale = aiRef.current;
      setF((x) => {
        const n = { ...x };
        for (const k of stale) if (k in EMPTY && !touched.current.has(k)) n[k as keyof Form] = '';
        return n;
      });
      setStyle((cur) => {
        const n = { ...cur };
        for (const k of ['perspective', 'narrationShare', 'emotion', 'voice'] as const) if (stale.has(k) && !touched.current.has(k)) (n as Record<string, unknown>)[k] = DEFAULT_STYLE[k];
        if (stale.has('layout') && !touched.current.has('layout')) n.layout = DEFAULT_STYLE.layout;
        return n;
      });
      if (stale.has('format') && !touched.current.has('format')) setPreviewFormat('story-recap');
      setAi(new Set());
      setProject(p);
      setSuggestion(null);
      setPrepared({ id: p.id, key: acceptedKey });
      if (advance && stepRef.current === 2) setStep(3);
      return p.id;
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const waitForSetup = async (id: string, sourceKey: string) => {
    for (let attempt = 0; attempt < 300; attempt++) {
      if (currentSourceKeyRef.current !== sourceKey) throw new Error('영상 구간이 바뀌었어요. 다시 추천해 주세요.');
      const detail = await api.get(id);
      setProject(detail.project);
      if (detail.suggestion) setSuggestion(detail.suggestion);
      if (detail.project.status === 'setup') return;
      if (detail.project.status === 'error') throw new Error(detail.project.error ?? '영상 준비에 실패했어요');
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
    throw new Error('영상 분석 준비 시간이 초과됐어요. 다시 시도해 주세요.');
  };

  const recommendStep = (targetStep: 2 | 3 | 4 | 5) => {
    if (recommendBusyStep !== null) return;
    setRecommendDialogStep(targetStep);
    setRecommendResults({});
    setRecommendErrors({});
    setError('');
  };

  const requestRecommendation = async (provider: AIProvider) => {
    if (recommendBusyStep !== null || recommendDialogStep === null) return;
    const targetStep = recommendDialogStep;
    const sourceKey = currentSourceKey;
    setRecommendBusyStep(targetStep);
    setRecommendProvider(provider);
    setRecommendErrors((current) => ({ ...current, [provider]: undefined }));
    setRecommendResults((current) => ({ ...current, [provider]: undefined }));
    try {
      const id = prepared?.key === sourceKey ? prepared.id : await startPrepare(false);
      if (!id) throw new Error('영상 준비에 실패했어요. 소스와 구간을 확인하고 다시 시도해 주세요.');
      const expectedSourceKey = prepared?.key === sourceKey ? sourceKey : currentSourceKeyRef.current;
      await waitForSetup(id, expectedSourceKey);
      const result = await api.suggest(id, provider);
      if (currentSourceKeyRef.current !== expectedSourceKey) throw new Error('영상 구간이 바뀌었어요. 다시 추천해 주세요.');
      setRecommendResults((current) => ({ ...current, [provider]: result }));
    } catch (e) {
      setRecommendErrors((current) => ({ ...current, [provider]: (e as Error).message }));
    } finally {
      setRecommendBusyStep(null);
      setRecommendProvider(null);
    }
  };

  const chooseRecommendation = (provider: AIProvider) => {
    if (recommendDialogStep === null) return;
    const result = recommendResults[provider];
    if (!result) return;
    setSuggestion(result);
    if (recommendDialogStep === 3 && result.recognized) {
      const recognized = result.recognized;
      setF((current) => ({
        ...current,
        title: current.title || recognized.title,
        year: current.year || recognized.year || '',
        director: current.director || recognized.director || '',
        cast: current.cast || recognized.cast?.join(', ') || '',
      }));
    }
    applySuggestion(result, recommendDialogStep);
    setRecommendDialogStep(null);
  };

  const searchTmdb = async () => {
    const query = tmdbQuery.trim();
    if (query.length < 2) {
      setTmdbError('작품명을 두 글자 이상 입력해 주세요');
      return;
    }
    setTmdbBusy(true);
    setTmdbError('');
    setTmdbResults([]);
    try {
      const { results } = await api.tmdbSearch(query);
      setTmdbResults(results);
      if (!results.length) setTmdbError('검색 결과가 없어요. 다른 제목으로 검색해 주세요.');
    } catch (e) {
      setTmdbError((e as Error).message);
    } finally {
      setTmdbBusy(false);
    }
  };

  const chooseTmdbWork = async (item: TmdbSearchResult) => {
    setTmdbSelecting(item.id);
    setTmdbError('');
    try {
      const work = await api.tmdbDetails(item.mediaType, item.id);
      setF((current) => ({
        ...current,
        title: work.title,
        year: work.year ?? '',
        director: work.director ?? '',
        cast: work.cast.join(', '),
        synopsis: work.overview,
      }));
      (['title', 'year', 'director', 'cast', 'synopsis'] as const).forEach(touch);
      setTmdbQuery(`${work.title}${work.year ? ` (${work.year})` : ''}`);
    } catch (e) {
      setTmdbError((e as Error).message);
    } finally {
      setTmdbSelecting(null);
    }
  };

  const next = async () => {
    setError('');
    if (step === 1) return setStep(2);
    if (step === 2) return startPrepare();
    if (step === 3) {
      if (!f.title.trim()) return setError('작품명을 입력해 주세요');
      return setStep(4);
    }
    if (step === 4) {
      if (targetProblem) return setError(targetProblem);
      return setStep(5);
    }
    if (step === 5) return setStep(6);
  };

  const cutSilence = async () => {
    if (silenceCutBusy || !clips.length) return;
    setSilenceCutBusy(true);
    setError('');
    try {
      const selectedIds = [...new Set(clips.map((clip) => clip.libraryId))];
      const wholeVideos = selectedIds.flatMap((libraryId) => {
        const item = items.find((entry) => entry.id === libraryId);
        return item?.status === 'ready' && item.duration > 0 ? [{ libraryId, start: 0, end: item.duration }] : [];
      });
      const result = await api.detectSpeechClips(wholeVideos);
      if (!result.clips.length) throw new Error('음성이 인식되지 않았어요. 대사가 있는 영상을 확인해 주세요.');
      const detectedKey = JSON.stringify({ clips: result.clips, ref: reference?.videoId });
      setClips(result.clips);
      currentSourceKeyRef.current = detectedKey;
      setSilenceCutKey(detectedKey);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSilenceCutBusy(false);
    }
  };

  const retryPrepare = async () => {
    if (!project) return;
    setError('');
    try {
      await api.retry(project.id);
      setProject({ ...project, status: 'uploaded', error: undefined });
      setPollNonce((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // 입력칸에서 Enter를 눌러도 만들기가 시작되지 않도록, 버튼 클릭으로만 시작한다.
  const submit = async () => {
    if (!prepared || project?.status !== 'setup') return setError('준비가 끝난 뒤에 만들 수 있어요');
    if (!f.title.trim()) return setError('작품명을 입력해 주세요');
    const work: WorkInfo = {
      title: f.title.trim(),
      ...(f.year && { year: f.year.trim() }),
      ...(f.director && { director: f.director.trim() }),
      ...(f.cast && { cast: list(f.cast) }),
      ...(f.platforms && { platforms: list(f.platforms) }),
      ...(f.characters && { characters: characters(f.characters) }),
      ...(f.synopsis && { synopsis: f.synopsis.trim() }),
    };
    setBusy(true);
    setError('');
    try {
      await api.start(prepared.id, { work, prompt: f.prompt.trim(), targetSec: target, style });
      onCreated(prepared.id, editorFirst);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const badge = (k: Key) => (ai.has(k) ? <em className="ai-badge">AI 추천</em> : null);
  const field = (label: string, k: keyof Form, placeholder = '', area = false) => (
    <label className="field">
      <span>
        {label} {badge(k)}
      </span>
      {area ? (
        <textarea aria-label={label} value={f[k]} onChange={set(k)} placeholder={placeholder} rows={3} />
      ) : (
        <input aria-label={label} value={f[k]} onChange={set(k)} placeholder={placeholder} />
      )}
    </label>
  );

  const canNext = recommendBusyStep === null && (
    step === 1 ? clipsPreviewReady : step === 2 ? !clipProblem && !busy && !silenceCutBusy : step === 3 ? !preparing && !prepareFailed : step === 4 || step === 5
  );
  const rec = suggestion?.recognized;
  const reviewReady = !!prepared && prepared.key === currentSourceKey && project?.status === 'setup';
  const stepComplete = [
    clipsPreviewReady,
    !clipProblem,
    !!f.title.trim(),
    !targetProblem && (style.narrationMode === 'caption' || !!style.voice),
    !targetProblem && !!previewFormat,
    reviewReady && !!f.title.trim() && !targetProblem,
  ];
  const stepStyle = (s: Style) => {
    for (const k of ['perspective', 'narrationShare', 'emotion', 'voice'] as const) if (s[k] !== style[k]) touch(k);
    setStyle(s);
  };

  return (
    <div className={`wizard-layout ${editorFirst ? 'editor-setup' : ''} ${step === 6 ? 'review-mode' : ''} ${step <= 5 ? 'preview-hidden' : ''}`}>
    <form className={`new-project wizard ${editorFirst ? 'editor-setup-form' : ''}`} onSubmit={(e) => e.preventDefault()}>
      {editorFirst ? <p className="creation-mode-banner">편집실에서 만들기 · 왼쪽 단계 탭을 오가며 소스부터 화면 구성까지 언제든 설정할 수 있어요.</p> : null}
      <ol className="stepper" aria-label="만들기 단계">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={`${i + 1 === step ? 'on' : i + 1 < step ? 'done' : ''} ${stepComplete[i] ? 'complete' : 'incomplete'}`}
            aria-current={i + 1 === step ? 'step' : undefined}
          >
            <button
              type="button"
              className="stepper-step"
              onClick={() => {
                setError('');
                setStep(i + 1);
              }}
              aria-label={`${i + 1}단계 ${s}, ${stepComplete[i] ? '완료' : '미완료'}`}
            >
              <b>{i + 1}</b>
              <span>{s}</span>
              <span className="stepper-status">{stepComplete[i] ? '완료' : '미완료'}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className={`wizard-content-scroll ${editorFirst ? 'editor-setup-stage' : ''}`}>
      {step === 1 ? (
        <>
          <SourcePicker items={items} clips={clips} onRemove={(i) => setClips((cs) => {
            const libraryId = cs[i]?.libraryId;
            return libraryId ? cs.filter((clip) => clip.libraryId !== libraryId) : cs;
          })} onUse={pick} onChanged={refresh} />
          <div hidden>
            <ReferencePicker value={reference} onChange={setReference} onPick={(it) => { pick(it); void refresh(); }} onScene={setScene} />
          </div>
          <p className="muted small" aria-live="polite">고른 클립 {clips.length}개{clips.length ? ` · 합계 ${mmss(total)}` : ''}</p>
          {clips.length > 0 && !clipsPreviewReady ? <p className="muted small" role="status">영상 업로드와 미리보기 준비가 끝나면 다음 단계로 이동할 수 있어요.</p> : null}
        </>
      ) : null}

      {step === 2 ? (
        <section className="card clip-range-step">
          <div className="wizard-stage-head">
            <h3>사용할 구간 정하기</h3>
            <div className="wizard-stage-actions">
              <button type="button" className="primary" onClick={() => void cutSilence()} disabled={busy || preparing || recommendBusyStep !== null || silenceCutBusy || clips.length === 0 || !clipsPreviewReady}>
                {silenceCutBusy ? '음성 분석 중…' : '무음 자르기'}
              </button>
              <AIRecommendButton loading={recommendBusyStep === 2} disabled={busy || silenceCutBusy || recommendBusyStep !== null} onClick={() => void recommendStep(2)} />
            </div>
          </div>
          <p className="muted small">버튼을 누르면 선택한 영상 전체를 분석해 음성이 있는 부분만 여러 클립으로 나누고 무음 구간을 제거해요. 인식된 대사는 자막으로 표시됩니다. 클립 개수는 제한하지 않으며, 5개 제한은 나레이션에만 적용돼요.</p>
          {silenceCutBusy ? <p className="prep-status" role="status"><span className="spinner" aria-hidden="true" />음성을 인식해 무음 구간을 자르는 중이에요…</p> : null}
          {silenceCutKey === currentSourceKey && clips.length ? <p className="ok small" role="status">음성 구간으로 클립을 나눴어요. 각 클립은 직접 조정할 수 있습니다.</p> : null}
          {reference && scene ? <p className="ref-scene small">참고 숏츠 장면: “{scene}” — 원본에서 이 장면 근처로 구간을 맞춰 주세요.</p> : null}
          <ClipList clips={clips} items={items} onChange={setClips} />
          <p className="muted" data-testid="total">
            선택 구간 합계 {mmss(total)} · 10초~10분, 1분 이상 만들려면 48초 이상
          </p>
          {clipProblem && clips.length ? <p className="error">{clipProblem}</p> : null}
          {ai.has('range') ? <p className="ok small" role="status">AI가 추천한 클립만 목록에 남겼어요. 필요하면 각 구간을 직접 조정할 수 있어요.</p> : null}
          {preparing ? <p className="prep-status" role="status"><span className="spinner" aria-hidden="true" />{STATUS_LABEL[project!.status]} 중 · 클립 준비와 대사 인식을 진행하고 있어요. 다른 단계로 이동해도 계속됩니다.</p> : null}
          {prepareFailed ? <div className="prep-status bad" role="status"><span>{project?.error ?? '영상 준비에 실패했어요.'}</span><button type="button" onClick={() => void retryPrepare()}>다시 시도</button></div> : null}
          {prepared?.key === currentSourceKey && project?.status === 'setup' ? <p className="prep-status done" role="status">영상 준비와 대사 인식이 끝났어요. AI 추천을 사용할 수 있습니다.</p> : null}
          {editorFirst ? (
            <div className="editor-setup-prepare">
              <p className="muted small">영상 준비는 이 단계에서 시작해요. 진행 중에도 다른 설정 단계로 이동할 수 있어요.</p>
              <button type="button" className="primary" onClick={() => void startPrepare(false)} disabled={busy || preparing || !!clipProblem || (prepared?.key === currentSourceKey && project?.status === 'setup')}>
                {preparing ? '영상 분석 중…' : prepared?.key === currentSourceKey && project?.status === 'setup' ? '영상 분석 완료' : '영상 분석 시작'}
              </button>
            </div>
          ) : <p className="muted small">“다음”을 누르면 영상 준비와 대사 인식이 시작돼요. 입력값은 자동으로 바뀌지 않으며, 각 단계의 AI 추천 버튼을 눌러 내용을 채울 수 있어요.</p>}
        </section>
      ) : null}

      {step === 3 ? (
        <section className="card">
          <div className="wizard-stage-head">
            <h3>작품 정보</h3>
            <AIRecommendButton loading={recommendBusyStep === 3} disabled={busy || recommendBusyStep !== null || !reviewReady} onClick={() => void recommendStep(3)} />
          </div>
          {!reviewReady ? <p className="muted small">작품 정보는 바로 입력할 수 있어요. AI 추천은 2단계의 영상 준비와 대사 인식이 끝난 뒤 사용할 수 있습니다.</p> : null}
          <div className="work-info-layout">
          <div className="work-search-pane">
          <div className="tmdb-search">
            <label className="field" htmlFor="tmdb-work-search">
              <span>TMDB에서 영화·드라마 정보 가져오기</span>
              <div className="tmdb-search-row">
                <input
                  id="tmdb-work-search"
                  value={tmdbQuery}
                  onChange={(event) => setTmdbQuery(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void searchTmdb(); } }}
                  placeholder="영화나 드라마 제목 검색"
                  autoComplete="off"
                />
                <button type="button" className="primary" onClick={() => void searchTmdb()} disabled={tmdbBusy || tmdbSelecting !== null || tmdbConfigured === false}>
                  {tmdbBusy ? '검색 중…' : '검색'}
                </button>
              </div>
            </label>
            {tmdbConfigured === false ? <p className="muted small">TMDB 검색을 사용하려면 .env에 TMDB_API_READ_ACCESS_TOKEN을 설정하고 서버를 다시 시작해 주세요.</p> : null}
            {tmdbError ? <p className="error small" role="status">{tmdbError}</p> : null}
            {tmdbResults.length ? (
              <div className="tmdb-results" aria-label="TMDB 검색 결과">
                {tmdbResults.map((item) => (
                  <button key={`${item.mediaType}-${item.id}`} type="button" className="tmdb-result" onClick={() => void chooseTmdbWork(item)} disabled={tmdbSelecting !== null}>
                    {item.posterUrl ? <img src={item.posterUrl} alt="" loading="lazy" /> : <span className="tmdb-no-poster">포스터 없음</span>}
                    <span className="tmdb-result-copy">
                      <strong>{item.title}{item.year ? ` (${item.year})` : ''}</strong>
                      <small>{item.mediaType === 'movie' ? '영화' : '드라마'}</small>
                      {item.overview ? <span>{item.overview}</span> : null}
                      {tmdbSelecting === item.id ? <em>정보 불러오는 중…</em> : null}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            <div className="tmdb-credit">
              <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer" aria-label="TMDB 웹사이트">
                <img src="https://www.themoviedb.org/assets/2/v4/logos/blue_long.svg" alt="TMDB" />
              </a>
              <span>영화·드라마 정보 제공: TMDB</span>
              <small>This product uses the TMDB API but is not endorsed or certified by TMDB.</small>
              <small>수익 창출을 목적으로 사용할 경우 TMDB 상업 라이선스 조건을 확인해 주세요.</small>
            </div>
          </div>
          </div>
          <div className="work-details-pane">
          {rec ? (
            <div className="guess">
              <span>
                AI가 장면을 보고 알아본 작품(추정): <strong>{rec.title}</strong>
                {rec.year ? ` (${rec.year})` : ''}
                {rec.director ? ` · ${rec.director}` : ''}
                {rec.cast?.length ? ` · ${rec.cast.join(', ')}` : ''}
              </span>
              <button
                type="button"
                aria-label="추정 적용"
                onClick={() => {
                  setF((x) => ({ ...x, title: rec.title, year: rec.year ?? x.year, director: rec.director ?? x.director, cast: rec.cast?.join(', ') ?? x.cast }));
                  (['title', 'year', 'director', 'cast'] as const).forEach(touch);
                }}
              >
                맞으면 적용
              </button>
            </div>
          ) : null}
          <div className="grid2">
            {field('작품명 *', 'title', '예: 네버랜드를 찾아서')}
            {field('연도', 'year', '2004')}
          {field('감독 / 드라마 제작자', 'director')}
            {field('출연 (쉼표로 구분)', 'cast', '조니 뎁, 케이트 윈슬렛')}
            {field('시청 가능 플랫폼 (쉼표로 구분)', 'platforms', '쿠팡플레이, 티빙')}
          </div>
          {field('등장인물 (한 줄에 "이름: 설명")', 'characters', '배리: 슬럼프에 빠진 극작가\n피터: 마음을 닫은 셋째 아들', true)}
          {field('줄거리 메모', 'synopsis', 'TMDB 정보가 들어오거나, 이 장면 전후 상황을 적어 주세요', true)}
          <p className="muted small">TMDB에서 선택한 작품 정보와 AI 추천은 직접 수정할 수 있어요. 장면만 보고 추정한 작품은 확인 전까지 따로 표시해요.</p>
          <WorkCheck title={f.title} />
          </div>
          </div>
        </section>
      ) : null}

      {step === 4 ? (
        <section className="card style-configuration-step">
          <div className="wizard-stage-head style-configuration-head">
            <div>
              <h3>길이와 나레이션 설정</h3>
              <p className="muted small">영상의 길이와 나레이션 스타일을 설정해요. 초보자도 쉽게 원하는 분위기로 만들 수 있어요.</p>
            </div>
            <AIRecommendButton loading={recommendBusyStep === 4} disabled={busy || recommendBusyStep !== null} onClick={() => void recommendStep(4)} />
          </div>
          <fieldset className="targets">
            <legend>영상 길이 {badge('target')}</legend>
            {TARGETS.map((t, index) => (
              <label key={t.sec} className={target === t.sec ? 'on' : ''}>
                <input
                  type="radio"
                  name="target"
                  value={t.sec}
                  checked={target === t.sec}
                  onChange={() => {
                    touch('target');
                    setTarget(t.sec);
                  }}
                />
                <strong>{t.label}</strong>
                <small>{['가볍고 핵심만', '조금 더 자세하게', '여유 있게 깊이 있게'][index]}</small>
              </label>
            ))}
          </fieldset>
          {targetProblem ? <p className="error small">{targetProblem}</p> : null}
          <div className="style-step-grid">
          <section className="style-request-pane">
            <h4>영상 구성 요청 <span>선택</span></h4>
            <p className="muted small">비워 두면 AI가 장면의 도입·전개·감정 변화·마무리와 편집 리듬을 분석해 구체적으로 제안해요.</p>
            {field('원하는 분위기나 꼭 넣고 싶은 내용', 'prompt', '예: 첫 장면은 갈등으로 시선을 끌고, 인물의 선택과 감정 변화를 대사 중심으로 따라간 뒤 여운 있는 질문으로 마무리해 주세요.', true)}
          </section>
          <section className="style-settings-pane">
          <h4>나레이션 및 스타일 설정</h4>
          <p className="muted small">나레이션은 도입·중간·마무리에 나눠 최대 5개 구간으로 배치해요.</p>
          {(['perspective', 'narrationShare', 'emotion', 'voice'] as const).some((k) => ai.has(k)) ? (
            <p className="small">
              <em className="ai-badge">AI 추천</em> 해설 시각·비중·성우·감정을 장면 분위기에 맞춰 골랐어요.
            </p>
          ) : null}
          <StylePanel style={style} options={options} onChange={stepStyle} narrationControl="segmented" />
          </section>
          </div>
        </section>
      ) : null}

      {step === 5 ? (
        <>
          {ai.has('layout') ? <p className="ok small" role="status">AI가 추천한 화면 구성을 적용했어요. 위치와 색은 직접 바꿀 수 있어요.</p> : null}
          <ScreenStep
            format={previewFormat}
            onFormat={(format) => { touch('format'); setPreviewFormat(format); }}
            layout={style.layout}
            onChange={(layout) => { touch('layout'); setStyle((s) => ({ ...s, layout })); }}
            title={f.title}
            clips={clips}
            items={items}
            reference={reference}
            onRecommend={() => void recommendStep(5)}
            recommendBusy={busy || recommendBusyStep !== null}
          />
        </>
      ) : null}

      {step === 6 ? (
        <section className="card review-final">
          <div className="review-final-heading"><div><h3>최종 확인</h3><p>초안을 만들기 전에 영상과 설정을 확인해 주세요.</p></div><span className={reviewReady ? 'review-ready' : 'review-pending'}>{reviewReady ? '준비 완료' : '영상 분석 필요'}</span></div>
          <div className="review-final-grid">
            <section className="review-final-player">
              <h4>최종 영상 미리보기</h4>
              <PreviewPlayer clips={clips} items={items} format={previewFormat} style={style} title={f.title} />
            </section>
            <div className="review-final-summary">
              <section className="review-summary-card">
                <div className="review-summary-head"><h4>클립 구성</h4><button type="button" className="ghost" onClick={() => { setError(''); setStep(2); }}>구간 수정</button></div>
                <p className="review-summary-total">클립 {clips.length}개 <span>·</span> 총 {mmss(total)}</p>
                <ol className="review-clip-list">{clips.map((clip, i) => {
                  const item = items.find((it) => it.id === clip.libraryId);
                  return <li key={`${clip.libraryId}-${i}`}><span className="review-clip-number">{i + 1}</span><span className="review-clip-name">{item?.title ?? '영상'}<small>{mmss(clip.start)}–{mmss(clip.end)} · {mmss(clip.end - clip.start)}</small></span></li>;
                })}</ol>
              </section>
              <section className="review-summary-card">
                <div className="review-summary-head"><h4>작품 정보</h4><button type="button" className="ghost" onClick={() => { setError(''); setStep(3); }}>수정</button></div>
                <strong>{f.title || '작품명 미입력'}{f.year ? ` (${f.year})` : ''}</strong>
                {f.director ? <p className="muted small">{f.director}{f.cast ? ` · ${f.cast}` : ''}</p> : null}
              </section>
              <section className="review-summary-card">
                <div className="review-summary-head"><h4>길이·스타일·화면</h4><button type="button" className="ghost" onClick={() => { setError(''); setStep(4); }}>수정</button></div>
                <div className="review-tags"><span>{targetLabel(target)}</span><span>{previewFormat === 'story-recap' ? '스토리형' : '명작 메시지형'}</span><span>{style.narrationShare === 'auto' ? '나레이션 자동' : `나레이션 ${Math.round(style.narrationShare * 100)}%`}</span><span>{style.narrationMode === 'caption' ? '나레이션 자막만' : style.voice ? options?.voices.find((v) => v.id === style.voice)?.label ?? style.voice : '기본 성우'}</span><span>{style.emotion === 'auto' ? '감정 자동' : EMOTIONS[style.emotion]?.label}</span><span>{style.perspective === 'auto' ? '해설 자동' : PERSPECTIVES[style.perspective]?.label}</span></div>
                {f.prompt ? <p className="review-prompt">“{f.prompt}”</p> : null}
                <button type="button" className="link review-screen-edit" onClick={() => { setError(''); setStep(5); }}>화면 구성 수정</button>
              </section>
              <section className="review-cost-card"><span>예상 AI 비용</span><strong data-testid="cost">약 {cost.krw.toLocaleString()}원</strong><small>실제 사용량에 따라 달라질 수 있어요.</small></section>
            </div>
          </div>
        </section>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
      </div>

      {!editorFirst ? <div className="wizard-nav">
        {step > 1 ? (
          <button type="button" className="ghost wizard-nav-button" onClick={() => (setError(''), setStep(step - 1))}>
            이전
          </button>
        ) : (
          <span />
        )}
        {step < 6 ? (
          <button type="button" className="primary wizard-nav-button" onClick={() => void next()} disabled={!canNext || silenceCutBusy}>
            {busy ? '준비 시작하는 중…' : '다음'}
          </button>
        ) : (
          <button className="primary" type="button" onClick={() => void submit()} disabled={busy || recommendBusyStep !== null || !reviewReady || !f.title.trim() || !!targetProblem}>
            {busy ? '초안 준비 중…' : editorFirst ? '초안 만들고 편집실 열기' : '초안 만들기'}
          </button>
        )}
      </div>
      : step === 6 ? <div className="wizard-nav editor-setup-submit">
        <button className="primary" type="button" onClick={() => void submit()} disabled={busy || recommendBusyStep !== null || !reviewReady || !f.title.trim() || !!targetProblem}>
          {busy ? '초안 준비 중…' : '초안 만들고 편집실 열기'}
        </button>
      </div> : null}
    </form>
    <AIRecommendModal
      step={recommendDialogStep}
      providers={aiProviders}
      results={recommendResults}
      errors={recommendErrors}
      loadingProvider={recommendProvider}
      onSelect={chooseRecommendation}
      onRequest={(provider) => void requestRecommendation(provider)}
      onClose={() => setRecommendDialogStep(null)}
    />
    </div>
  );
};
