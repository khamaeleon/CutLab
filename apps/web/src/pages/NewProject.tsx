import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_STYLE, TARGETS, estimateCost, targetLabel, type Style, type TargetSec, type WorkInfo } from '@cutlab/core';
import { api, mmss, STATUS_LABEL, type Clip, type LibraryItem, type Project, type Reference, type Suggestion, type VoiceOptions } from '../api';
import { ClipList } from '../new/ClipList';
import { ReferencePicker } from '../new/ReferencePicker';
import { SourcePicker } from '../new/SourcePicker';
import { useAutoUse } from '../new/autoUse';
import { StylePanel } from '../new/StylePanel';
import { WizardPreview } from '../new/WizardPreview';
import { ScreenStep } from '../new/ScreenStep';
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
type Key = keyof Form | 'target' | 'perspective' | 'narrationShare' | 'emotion' | 'voice';
const EMPTY: Form = { title: '', year: '', director: '', cast: '', platforms: '', characters: '', synopsis: '', prompt: '' };
const STEPS = ['소스', '구간', '작품 정보', '길이·스타일', '화면 구성', '확인'];
const PREPARING = ['uploaded', 'preprocessing', 'transcribing', 'suggesting'];

export const NewProject: React.FC<{ onCreated: (id: string) => void; draftId?: string }> = ({ onCreated, draftId }) => {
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
  // 준비(이어붙이기·대사 인식·자동 입력) 상태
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

  /** 추천을 사용자가 아직 손대지 않은 칸에만 넣는다. */
  const applySuggestion = useCallback((s: Suggestion) => {
    const filled = new Set<Key>();
    const put = (k: Key, v: string | undefined) => {
      if (!v || touched.current.has(k)) return;
      setF((x) => ({ ...x, [k]: v }));
      filled.add(k);
    };
    put('title', s.work.title);
    put('year', s.work.year);
    put('director', s.work.director);
    put('cast', s.work.cast?.join(', '));
    put('characters', s.work.characters?.map((c) => (c.note ? `${c.name}: ${c.note}` : c.name)).join('\n'));
    put('synopsis', s.work.synopsis);
    put('prompt', s.prompt);
    if (!touched.current.has('target') && TARGETS.some((t) => t.sec === s.targetSec)) {
      setTarget(s.targetSec as TargetSec);
      filled.add('target');
    }
    const styleKeys = (['perspective', 'narrationShare', 'emotion', 'voice'] as const).filter((k) => !touched.current.has(k) && s.style[k] !== undefined);
    if (styleKeys.length) {
      setStyle((cur) => {
        const next = { ...cur };
        for (const k of styleKeys) (next as Record<string, unknown>)[k] = s.style[k];
        return next;
      });
      styleKeys.forEach((k) => filled.add(k));
    }
    setAi((cur) => new Set([...cur, ...filled]));
  }, []);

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
          applySuggestion(d.suggestion);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prepared?.id, pollNonce]);

  const use = (it: LibraryItem) => {
    setClips((c) => [...c, { libraryId: it.id, start: 0, end: Math.round(Math.min(it.duration, 120) * 10) / 10 }]);
  };

  const pick = useAutoUse(items, use);
  const [scene, setScene] = useState<string | undefined>();

  const total = clips.reduce((s, c) => s + Math.max(0, c.end - c.start), 0);
  const clipProblem = selectionProblem(clips, items, 60);
  const targetProblem = selectionProblem(clips, items, target);
  const cost = useMemo(
    () => estimateCost({ usedSec: total, targetSec: target, share: style.narrationShare === 'auto' ? 0.65 : style.narrationShare, model: 'gpt-5.4-mini' }),
    [total, target, style.narrationShare],
  );
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    touch(k);
    setF({ ...f, [k]: e.target.value });
  };
  const preparing = !!project && PREPARING.includes(project.status);
  const prepareFailed = project?.status === 'error';

  /** 2단계 → 3단계: 구간·참고가 바뀌었으면 새로 준비한다. */
  const startPrepare = async () => {
    const key = JSON.stringify({ clips, ref: reference?.videoId });
    if (prepared && prepared.key === key) return setStep(3);
    setBusy(true);
    setError('');
    try {
      const p = await api.prepare({ clips, reference });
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
        return n;
      });
      setAi(new Set());
      setProject(p);
      setSuggestion(null);
      setPrepared({ id: p.id, key });
      if (stepRef.current === 2) setStep(3);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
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
      onCreated(prepared.id);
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

  const canNext =
    step === 1 ? clips.length > 0 : step === 2 ? !clipProblem && !busy : step === 3 ? !preparing && !prepareFailed : step === 4 || step === 5;
  const rec = suggestion?.recognized;
  const currentSourceKey = JSON.stringify({ clips, ref: reference?.videoId });
  const reviewReady = !!prepared && prepared.key === currentSourceKey && project?.status === 'setup';
  const stepComplete = [
    clips.length > 0,
    !clipProblem,
    !!f.title.trim(),
    !targetProblem && !!style.voice,
    !targetProblem && !!previewFormat,
    reviewReady && !!f.title.trim() && !targetProblem,
  ];
  const stepStyle = (s: Style) => {
    for (const k of ['perspective', 'narrationShare', 'emotion', 'voice'] as const) if (s[k] !== style[k]) touch(k);
    setStyle(s);
  };

  return (
    <div className="wizard-layout">
    <form className="new-project wizard" onSubmit={(e) => e.preventDefault()}>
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

      {step === 1 ? (
        <>
          <SourcePicker items={items} clips={clips} onRemove={(i) => setClips((cs) => cs.filter((_, j) => j !== i))} onUse={pick} onChanged={refresh} />
          <ReferencePicker value={reference} onChange={setReference} onPick={(it) => { pick(it); void refresh(); }} onScene={setScene} />
          <p className="muted small" aria-live="polite">고른 클립 {clips.length}개{clips.length ? ` · 합계 ${mmss(total)}` : ''}</p>
        </>
      ) : null}

      {step === 2 ? (
        <section className="card">
          <h3>쓸 구간 정하기</h3>
          {reference && scene ? <p className="ref-scene small">참고 숏츠 장면: “{scene}” — 원본에서 이 장면 근처로 구간을 맞춰 주세요.</p> : null}
          <ClipList clips={clips} items={items} onChange={setClips} />
          <p className="muted" data-testid="total">
            선택 구간 합계 {mmss(total)} · 10초~10분, 1분 이상 만들려면 48초 이상
          </p>
          {clipProblem && clips.length ? <p className="error">{clipProblem}</p> : null}
          <p className="muted small">“다음”을 누르면 대사를 듣고 장면을 보고 다음 단계 입력칸을 AI가 채워요(20~40초, 약 20~40원).</p>
        </section>
      ) : null}

      {step >= 3 && project && (preparing || prepareFailed || project.suggestError) ? (
        <div className={`prep-status ${prepareFailed ? 'bad' : ''}`} role="status">
          {preparing ? (
            <>
              <span className="spinner" aria-hidden="true" /> {STATUS_LABEL[project.status]}… 끝나면 아래 칸이 자동으로 채워져요. 그동안 직접 입력해도 돼요.
            </>
          ) : prepareFailed ? (
            <>
              {project.error}{' '}
              <button
                type="button"
                onClick={async () => {
                  setError('');
                  try {
                    await api.retry(project.id);
                    setProject({ ...project, status: 'uploaded', error: undefined });
                    setPollNonce((n) => n + 1);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                다시 시도
              </button>
            </>
          ) : (
            <>자동 입력을 하지 못했어요({project.suggestError}). 직접 입력해 주세요.</>
          )}
        </div>
      ) : null}

      {step === 3 ? (
        <section className="card">
          <h3>작품 정보</h3>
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
            {field('감독', 'director')}
            {field('출연 (쉼표로 구분)', 'cast', '조니 뎁, 케이트 윈슬렛')}
            {field('시청 가능 플랫폼 (쉼표로 구분)', 'platforms', '쿠팡플레이, 티빙')}
          </div>
          {field('등장인물 (한 줄에 "이름: 설명")', 'characters', '배리: 슬럼프에 빠진 극작가\n피터: 마음을 닫은 셋째 아들', true)}
          {field('줄거리 메모', 'synopsis', '이 장면 전후 상황을 짧게 적어 주면 내레이션이 정확해져요', true)}
          <p className="muted small">작품명은 퍼블릭 도메인 정보·파일 이름·대사에서만 자동으로 채워요. 틀린 정보는 내레이션에 그대로 들어가니 꼭 확인해 주세요.</p>
        </section>
      ) : null}

      {step === 4 ? (
        <section className="card">
          <h3>길이·스타일</h3>
          {field('프롬프트 (선택)', 'prompt', '비워 두면 AI가 장면을 분석해서 알아서 구성해요', true)}
          <fieldset className="targets">
            <legend>만들 길이 {badge('target')}</legend>
            {TARGETS.map((t) => (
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
                {t.label}
              </label>
            ))}
          </fieldset>
          {targetProblem ? <p className="error small">{targetProblem}</p> : null}
          {(['perspective', 'narrationShare', 'emotion', 'voice'] as const).some((k) => ai.has(k)) ? (
            <p className="small">
              <em className="ai-badge">AI 추천</em> 해설 시각·비중·성우·감정을 장면 분위기에 맞춰 골랐어요.
            </p>
          ) : null}
          <StylePanel style={style} options={options} onChange={stepStyle} />
        </section>
      ) : null}

      {step === 5 ? (
        <ScreenStep
          format={previewFormat}
          onFormat={setPreviewFormat}
          layout={style.layout}
          onChange={(layout) => setStyle((s) => ({ ...s, layout }))}
          title={f.title}
          clips={clips}
          items={items}
          reference={reference}
        />
      ) : null}

      {step === 6 ? (
        <section className="card review">
          <h3>확인</h3>
          <dl>
            <dt>작품</dt>
            <dd>{f.title}{f.year ? ` (${f.year})` : ''}</dd>
            <dt>구간</dt>
            <dd>클립 {clips.length}개 · {mmss(total)}</dd>
            <dt>길이</dt>
            <dd>{targetLabel(target)}</dd>
            <dt>프롬프트</dt>
            <dd>{f.prompt || '(AI가 알아서)'}</dd>
            {reference ? (
              <>
                <dt>참고 숏츠</dt>
                <dd>{reference.title}</dd>
              </>
            ) : null}
          </dl>
          <p className="cost" data-testid="cost">
            예상 비용 약 {cost.krw.toLocaleString()}원 <span className="muted small">(실제 사용량으로 기록돼요)</span>
          </p>
        </section>
      ) : null}

      {error ? <p className="error">{error}</p> : null}

      <div className="wizard-nav">
        {step > 1 ? (
          <button type="button" className="ghost" onClick={() => (setError(''), setStep(step - 1))}>
            이전
          </button>
        ) : (
          <span />
        )}
        {step < 6 ? (
          <button type="button" className="primary" onClick={() => void next()} disabled={!canNext}>
            {busy ? '준비 시작하는 중…' : '다음'}
          </button>
        ) : (
          <button className="primary" type="button" onClick={() => void submit()} disabled={busy || !reviewReady || !f.title.trim() || !!targetProblem}>
            {busy ? '시작하는 중…' : '초안 만들기'}
          </button>
        )}
      </div>
    </form>
    <WizardPreview
      step={step}
      clips={clips}
      items={items}
      reference={reference}
      work={f}
      target={target}
      style={style}
      options={options}
      costKrw={cost.krw}
      status={project?.status}
      format={previewFormat}
      onFormat={setPreviewFormat}
    />
    </div>
  );
};
