import { findBanned } from './banned-words';
import { targetLabel } from './formats';
import type { FormatId, GuardrailRule, Timeline, Utterance } from './timeline';
import { narrationSeconds, segmentDuration, totalDuration } from './timing';

export type GuardrailIssue = {
  rule: GuardrailRule;
  severity: 'block' | 'warn';
  message: string;
  segmentIds?: string[];
};

export const LIMITS = {
  minCoverage: 0.6,
  maxRawRun: 5,
  recommended: [30, 120] as const,
  hardMax: 180,
};

/** 첫 장면에서 이 시간 안에 말이 시작돼야 한다(초). */
const OPENING_SEC = 1;

const s1 = (n: number) => `${Math.round(n * 10) / 10}초`;

export function checkGuardrails(
  t: Timeline,
  ctx: { recentFormats: FormatId[]; overflow?: string[]; utterances?: Utterance[]; textOverflow?: string[] },
): GuardrailIssue[] {
  const issues: GuardrailIssue[] = [];
  const total = totalDuration(t);

  if (total > 0) {
    const cov = narrationSeconds(t) / total;
    if (!t.editingPreset && t.narrationMode !== 'caption' && cov < LIMITS.minCoverage - 1e-9) {
      issues.push({
        rule: 'narration-coverage',
        severity: 'warn',
        message: `내레이션 비중 ${Math.round(cov * 100)}%: 60% 이상이어야 재사용 콘텐츠로 판정될 위험이 줄어요`,
      });
    }
  }

  let run: string[] = [];
  let runSec = 0;
  const flush = () => {
    if (!t.editingPreset && runSec > LIMITS.maxRawRun + 1e-9) {
      issues.push({
        rule: 'raw-audio-run',
        severity: 'block',
        message: `원본 대사만 ${s1(runSec)} 연속: 한 번에 5초 이하로 줄여 주세요`,
        segmentIds: run,
      });
    }
    run = [];
    runSec = 0;
  };
  for (const seg of t.segments) {
    if (seg.type === 'dialogue') {
      run.push(seg.id);
      runSec += segmentDuration(seg);
    } else flush();
  }
  flush();

  if (total > LIMITS.hardMax) {
    issues.push({ rule: 'length', severity: 'block', message: `전체 ${s1(total)}: Shorts는 180초를 넘을 수 없어요` });
  } else if (t.targetSec) {
    if (Math.abs(total - t.targetSec) > Math.max(8, t.targetSec * 0.15)) {
      issues.push({ rule: 'length', severity: 'warn', message: `전체 ${s1(total)}: 목표 ${targetLabel(t.targetSec)}에서 많이 벗어났어요` });
    }
  } else if (total < LIMITS.recommended[0] || total > LIMITS.recommended[1]) {
    issues.push({ rule: 'length', severity: 'warn', message: `전체 ${s1(total)}: 30~120초를 권장해요` });
  }

  const recent = ctx.recentFormats.slice(0, 2);
  if (recent.length === 2 && recent.every((f) => f === t.format)) {
    issues.push({ rule: 'format-repeat', severity: 'warn', message: '같은 포맷이 3편 연속이에요. 다른 포맷을 고려해 보세요' });
  }

  const texts = [...t.title, ...t.segments.flatMap((s) => [s.caption ?? '', 'narration' in s ? s.narration ?? '' : ''])];
  const banned = [...new Set(texts.flatMap(findBanned))];
  if (banned.length) {
    issues.push({
      rule: 'banned-words',
      severity: 'warn',
      message: `광고 제한 위험 표현: ${banned.join(', ')}`,
    });
  }

  if (ctx.overflow?.length) {
    issues.push({
      rule: 'narration-overflow',
      severity: 'warn',
      message: '클립 끝이라 내레이션이 장면보다 길어요. 문장을 줄이거나 구간을 바꿔 주세요',
      segmentIds: ctx.overflow,
    });
  }
  const silent = t.segments.filter((s) => t.narrationMode !== 'caption' && s.type !== 'dialogue' && !s.narrationMuted && s.narration && !s.audio).map((s) => s.id);
  if (silent.length) {
    issues.push({
      rule: 'missing-audio',
      severity: 'block',
      message: '음성이 없는 내레이션이 있어요. 변경 저장이나 다시 시도로 음성을 만들어 주세요',
      segmentIds: silent,
    });
  }

  const isKorean = (lang?: string) => !lang || /^(ko|korean)$/i.test(lang);
  const foreign = t.segments
    .filter((s) => s.type === 'dialogue' && !s.caption)
    .filter((s) => (ctx.utterances ?? []).some((u) => !isKorean(u.lang) && u.end > (s.src as number[])[0] && u.start < (s.src as number[])[1]))
    .map((s) => s.id);
  if (foreign.length) {
    issues.push({
      rule: 'untranslated-dialogue',
      severity: 'warn',
      message: '외국어 대사에 한국어 자막이 없어요. 대사 자막 칸에 번역을 적어 주세요',
      segmentIds: foreign,
    });
  }

  const sounds = t.segments.reduce((n, s) => n + (s.sfx?.length ?? 0), 0);
  if (total > 0 && sounds > Math.max(1, Math.floor(total / 10))) {
    issues.push({ rule: 'sfx-density', severity: 'warn', message: `효과음 ${sounds}개: 10초에 1개 이하를 권장해요(과하면 산만해요)` });
  }

  const first = t.segments[0];
  if (first && !t.editingPreset && ctx.utterances) {
    const voiced = first.type !== 'dialogue' && !!first.narration && t.narrationMode !== 'caption' && !first.narrationMuted;
    const start = first.type === 'freeze' ? first.src : first.src[0];
    const talks = first.type !== 'freeze' && ctx.utterances.some((u) => u.start < start + OPENING_SEC && u.end > start);
    if (!voiced && !talks) {
      issues.push({
        rule: 'silent-opening',
        severity: 'warn',
        message: '첫 장면이 조용해요. 대사나 내레이션으로 바로 시작해야 시청자가 덜 넘겨요',
        segmentIds: [first.id],
      });
    }
  }

  if (ctx.textOverflow?.length) {
    issues.push({ rule: 'text-overflow', severity: 'warn', message: `글자가 화면을 넘쳐요: ${ctx.textOverflow.join(', ')}` });
  }
  return issues;
}

/** 무시할 수 없는 차단 규칙 */
export const HARD_BLOCKS: GuardrailRule[] = ['missing-audio'];

export function markEdited(t: Timeline): Timeline {
  return { ...t, confirmed: false };
}

export function canRender(t: Timeline, issues: GuardrailIssue[]): boolean {
  if (!t.confirmed) return false;
  return issues.every((i) => i.severity !== 'block' || (!HARD_BLOCKS.includes(i.rule) && t.overrides.includes(i.rule)));
}

/** 효과·효과음 시점을 구간 안으로, 댓글 카드를 영상 안으로 맞춘다. */
export function clampExtras(t: Timeline): Timeline {
  const cl = (v: number, max: number) => Math.round(Math.min(Math.max(0, v), Math.max(0, max)) * 1000) / 1000;
  const segments = t.segments.map((s) => {
    const len = segmentDuration(s);
    const max = Math.max(0, len - 0.1);
    return {
      ...s,
      ...(s.fx && { fx: s.fx.map((f) => ({ ...f, at: cl(f.at, max) })) }),
      ...(s.sfx && { sfx: s.sfx.map((f) => ({ ...f, at: cl(f.at, max) })) }),
    };
  }) as Timeline['segments'];
  const total = segments.reduce((n, s) => n + segmentDuration(s), 0);
  const card = t.commentCard && { ...t.commentCard, dur: Math.min(t.commentCard.dur, total), at: cl(t.commentCard.at, total - Math.min(t.commentCard.dur, total)) };
  return { ...t, segments, ...(card && { commentCard: card }) };
}
