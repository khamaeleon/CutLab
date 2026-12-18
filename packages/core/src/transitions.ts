import { segmentDuration } from './timing';
import type { Segment, Transition } from './timeline';

/** 전환 효과 규칙의 기준값 */
export const TRANSITION_RULES = {
  /** 대사 → 대사에서 원본 시간이 이만큼(초) 넘게 뛰면 시간 점프로 본다 */
  jumpSec: 120,
  /** 전환끼리 최소 간격(초) */
  minGapSec: 8,
  /** 한 영상에 넣는 최대 개수 */
  max: 5,
};

const srcStart = (s: Segment) => (s.type === 'freeze' ? s.src : s.src[0]);
const srcEnd = (s: Segment) => (s.type === 'freeze' ? s.src : s.src[1]);

/**
 * 컷마다 상황을 보고 전환 효과를 정한다(들어오는 구간의 effect.transition).
 * - 훅 → 첫 내레이션: 채널 오프닝 필름 띠가 있으면 넣지 않고, 없으면 빛 번짐
 * - 내레이션 ↔ 대사가 바뀌는 곳: 금빛 빛 번짐(부드럽게)
 * - 마지막 장면으로 크게 건너뛸 때: 줌 블러(절정, 한 번만)
 * - 대사 → 대사에서 원본 시간이 크게 뛸 때: 화이트 플래시(시간 점프)
 * - 그 밖에는 그냥 컷. 전환끼리 minGapSec 넘게 띄우고 max개까지
 */
export function assignTransitions(segments: Segment[], opts: { introBand?: boolean } = {}): Segment[] {
  const R = TRANSITION_RULES;
  const out = segments.map((s) => {
    if (!s.effect?.transition) return s;
    const { transition: _t, ...rest } = s.effect;
    return { ...s, effect: Object.keys(rest).length ? rest : undefined } as Segment;
  });
  let at = 0;
  let last = -Infinity;
  let count = 0;
  let zoomed = false;
  for (let i = 0; i < out.length; i++) {
    const cur = out[i];
    if (i > 0) {
      const prev = out[i - 1];
      const jump = Math.abs(srcStart(cur) - srcEnd(prev));
      const typeChange = (prev.type === 'narrate') !== (cur.type === 'narrate');
      let kind: Transition | undefined;
      if (i === 1) kind = opts.introBand ? undefined : 'leak';
      else if (typeChange) kind = 'leak';
      else if (i === out.length - 1 && jump > R.jumpSec && !zoomed) kind = 'zoom';
      else if (prev.type === 'dialogue' && cur.type === 'dialogue' && jump > R.jumpSec) kind = 'flash';
      if (kind && at - last >= R.minGapSec && count < R.max) {
        out[i] = { ...cur, effect: { ...(cur.effect ?? {}), transition: kind } } as Segment;
        last = at;
        count++;
        if (kind === 'zoom') zoomed = true;
      }
    }
    at += segmentDuration(cur);
  }
  return out;
}
