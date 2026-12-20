import type { Segment, Utterance } from './timeline';
import { dropHallucinations } from './hallucination';

/** 말 끊김 방지 기준값 */
export const SNAP = {
  /** 대사 시작 전·끝 뒤 여유(초) */
  padBefore: 0.2,
  padAfter: 0.3,
  /** 이 정도(초) 넘게 대사에 걸쳐 있어야 걸친 것으로 본다(인식 시각의 작은 오차는 무시) */
  overlap: 0.1,
  /** 한쪽으로 최대 이만큼(초)까지만 늘린다 */
  maxExtend: 6,
  /** 끝나지 않은 문장(마침표·물음표 없이 끝남)이 이 간격(초) 안에 다음 말로 이어지면 같은 문장으로 본다 */
  joinGap: 0.3,
  /** 줄이거나 맞춘 뒤에도 대사 장면은 이 길이(초)보다 짧아지지 않게 */
  minLen: 1.5,
  /** 검수: 장면 경계 양쪽으로 이만큼(초) 넘게 말이 걸쳐 있으면 말을 자른 것으로 본다 */
  cutTolerance: 0.15,
};

/** 마침표·물음표·느낌표·말줄임표로 끝나면 문장이 끝난 것으로 본다 */
const endsSentence = (text: string) => /[.?!…。]["'」』)]*\s*$/.test(text);

/**
 * 대사 장면의 시작·끝이 말하는 도중이면, 그 말이 다 들어가도록 구간을 늘린다(시간을 줄이려고 말을 자르지 않는다).
 * 잘린 그 말까지만 늘리고(뒤이어지는 다른 말은 끌고 오지 않음. 단 끝이 안 난 문장이 쉼 없이 이어지면 그 문장 끝까지), 한쪽으로 maxExtend초까지만, 다른 구간과 겹치지 않게 한다.
 * 걸친 말은 한도 안이면 반드시 넣고, 문장이 이어지면 한도 안에 들어가는 말까지 더 넣는다(말과 말 사이에서 끝남).
 * 걸친 말조차 한도 밖이면 늘리는 대신 그 말이 시작되기 전(시작 쪽은 끝난 뒤)에서 끊는다. 어느 쪽이든 말 가운데서는 자르지 않는다.
 * 그렇게 줄이면 장면이 minLen초보다 짧아질 때만 한도까지 늘리는 것으로 물러선다.
 */
export function snapToSpeech(segments: Segment[], rawUtterances: Utterance[], duration: number): Segment[] {
  const lines = dropHallucinations(rawUtterances);
  const ranges = segments.map((s) => (s.type === 'freeze' ? [s.src, s.src] : s.src) as [number, number]);
  // 쉼 없이 이어지는 앞뒤 말(같은 문장일 수 있음)
  const nextOf = (u: Utterance) => lines.find((x) => x !== u && x.start >= u.end - 1e-6 && x.start - u.end <= SNAP.joinGap);
  const prevOf = (u: Utterance) => lines.find((x) => x !== u && x.end <= u.start + 1e-6 && u.start - x.end <= SNAP.joinGap);
  return segments.map((s, i) => {
    if (s.type !== 'dialogue') return s;
    const [a0, b0] = s.src;
    // 다른 구간과 겹치지 않는 한계
    let lo = Math.max(0, a0 - SNAP.maxExtend);
    let hi = Math.min(duration, b0 + SNAP.maxExtend);
    ranges.forEach(([x, y], j) => {
      if (j === i) return;
      if (y <= a0 + 1e-6) lo = Math.max(lo, y);
      if (x >= b0 - 1e-6) hi = Math.min(hi, x);
    });
    let a = a0;
    let b = b0;
    // ----- 시작: 걸친 말이 다 들어가게 앞으로. 한도를 넘으면 그 말이 끝난 뒤에서 시작 -----
    const head = lines.find((u) => u.start < a0 - SNAP.overlap && u.end > a0 + SNAP.overlap);
    if (head) {
      const prevEnd = Math.max(-Infinity, ...lines.filter((x) => x.end <= head.start + 1e-6).map((x) => x.end));
      if (head.start >= lo - 1e-6) a = Math.max(head.start - SNAP.padBefore, prevEnd, lo);
      else {
        // 끝이 안 난 문장이면 그 문장이 끝나는 말까지 건너뛴다
        let last = head;
        for (let n = nextOf(last); n && !endsSentence(last.text) && n.end < b0; n = nextOf(last)) last = n;
        const nextStart = Math.min(Infinity, ...lines.filter((x) => x.start >= last.end - 1e-6).map((x) => x.start));
        const after = Math.min(last.end + SNAP.padAfter, nextStart);
        a = b0 - after >= SNAP.minLen ? after : lo;
      }
    }
    // ----- 끝: 걸친 말이 다 들어가게 뒤로(끝이 안 난 문장이면 한도 안에서 문장 끝까지). 걸친 말조차 한도를 넘으면 그 말이 시작되기 전에서 끝 -----
    const tail = lines.find((u) => u.start < b0 - SNAP.overlap && u.end > b0 + SNAP.overlap);
    if (tail) {
      if (tail.end <= hi + 1e-6) {
        // 걸친 말은 반드시 넣고, 문장이 안 끝났으면 한도 안에 들어가는 데까지 이어지는 말을 더 넣는다(말과 말 사이에서 끝남)
        let last = tail;
        for (let n = nextOf(last); n && !endsSentence(last.text) && n.end <= hi + 1e-6; n = nextOf(last)) last = n;
        const nextStart = Math.min(Infinity, ...lines.filter((x) => x.start >= last.end - 1e-6).map((x) => x.start));
        b = Math.max(b0, Math.min(hi, last.end + SNAP.padAfter, nextStart));
      } else {
        // 그 말과, 쉼 없이 이어진 앞말 중 문장이 안 끝난 것까지 거슬러 올라가 그 앞에서 끊는다
        let first = tail;
        for (let p = prevOf(first); p && !endsSentence(p.text) && p.start > a; p = prevOf(first)) first = p;
        const prevEnd = Math.max(-Infinity, ...lines.filter((x) => x.end <= first.start + 1e-6).map((x) => x.end));
        const before = Math.max(first.start - SNAP.padBefore, prevEnd);
        b = before - a >= SNAP.minLen ? before : hi;
      }
    }
    if (a === a0 && b === b0) return s;
    const src: [number, number] = [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000];
    ranges[i] = src; // 뒤 구간이 늘어날 때 이 구간과 겹치지 않게
    return { ...s, src } as Segment;
  });
}

/** 장면 경계가 아직 말 가운데를 자르는 곳(검수용). at은 완성 영상 시각(초) */
export function cutSpeech(segments: Segment[], rawUtterances: Utterance[]): Array<{ segment: string; at: number; text: string }> {
  const lines = dropHallucinations(rawUtterances);
  const out: Array<{ segment: string; at: number; text: string }> = [];
  let at = 0;
  for (const s of segments) {
    const dur = s.type === 'freeze' ? s.dur : s.src[1] - s.src[0];
    if (s.type === 'dialogue') {
      const [a, b] = s.src;
      for (const u of lines) {
        if (u.start < a - SNAP.cutTolerance && u.end > a + SNAP.cutTolerance) out.push({ segment: s.id, at, text: u.text });
        if (u.start < b - SNAP.cutTolerance && u.end > b + SNAP.cutTolerance) out.push({ segment: s.id, at: at + dur, text: u.text });
      }
    }
    at += dur;
  }
  return out;
}

/** 컷 경계 기준값 */
export const SHOT = {
  /** 장면 끝(시작)이 원본 화면 전환을 이만큼(초) 이하로 넘으면 다음(앞) 화면이 잠깐 비친다 → 전환 시각으로 맞춘다 */
  maxSliver: 0.5,
  /** 그렇게 맞추면서 잘려도 되는 말의 길이(초). 끝은 말꼬리라 조금 더, 시작은 첫 음절이 잘리지 않게 짧게 */
  speechLossEnd: 0.15,
  speechLossStart: 0.1,
  /** 맞춘 뒤에도 장면이 이 길이(초)보다 짧아지지는 않게 */
  minLen: 1.5,
};

/**
 * 장면 끝(시작)이 원본의 화면 전환 직후(직전)에 걸려 다른 화면이 0.5초도 안 되게 번쩍 비치면, 경계를 화면 전환 시각으로 맞춘다.
 * 원본에서 바로 이어지는 앞뒤 장면과 맞닿은 경계는 그대로 둔다(같은 화면이 이어짐). 대사가 잘리면 그대로 둔다.
 */
export function snapToShots(segments: Segment[], cuts: number[], rawUtterances: Utterance[]): Segment[] {
  if (!cuts.length) return segments;
  const lines = dropHallucinations(rawUtterances);
  const speechIn = (x: number, y: number) => lines.reduce((s, u) => s + Math.max(0, Math.min(y, u.end) - Math.max(x, u.start)), 0);
  const eps = 1e-6;
  return segments.map((s, i) => {
    if (s.type === 'freeze') return s;
    const [a0, b0] = s.src;
    const prev = segments[i - 1];
    const next = segments[i + 1];
    const joinedBefore = prev && prev.type !== 'freeze' && Math.abs(prev.src[1] - a0) < 0.05;
    const joinedAfter = next && next.type !== 'freeze' && Math.abs(next.src[0] - b0) < 0.05;
    const talk = s.type === 'dialogue';
    let a = a0;
    let b = b0;
    if (!joinedBefore) {
      const c = Math.max(-Infinity, ...cuts.filter((x) => x > a0 + eps && x <= a0 + SHOT.maxSliver));
      if (Number.isFinite(c) && (!talk || speechIn(a0, c) <= SHOT.speechLossStart)) a = c;
    }
    if (!joinedAfter) {
      const c = Math.min(Infinity, ...cuts.filter((x) => x < b0 - eps && x >= b0 - SHOT.maxSliver));
      if (Number.isFinite(c) && (!talk || speechIn(c, b0) <= SHOT.speechLossEnd)) b = c;
    }
    if ((a === a0 && b === b0) || b - a < SHOT.minLen) return s;
    return { ...s, src: [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000] } as Segment;
  });
}

/**
 * 장면 끝을 맞추기 전에 다시 받아 적을 범위: 대사 장면 앞뒤로 늘릴 수 있는 만큼(maxExtend, 다른 장면과 겹치지 않게).
 * 긴 원본을 한 번에 받아 적은 시각은 0.5~8초씩 어긋나서, 이 범위를 정확히 받아 적은 뒤 그 시각으로 장면 끝을 맞춘다.
 * 두 대사 장면 사이 틈은 가운데에서 나눠 범위끼리 겹치지 않게 한다(내레이션 장면은 넣지 않음).
 */
export function refineWindows(segments: Segment[], duration: number): Array<[number, number]> {
  const ranges = segments.map((s) => (s.type === 'freeze' ? [s.src, s.src] : s.src) as [number, number]);
  return segments.flatMap((s, i) => {
    if (s.type !== 'dialogue') return [];
    const [a, b] = s.src;
    let lo = Math.max(0, a - SNAP.maxExtend);
    let hi = Math.min(duration, b + SNAP.maxExtend);
    ranges.forEach(([x, y], j) => {
      if (j === i) return;
      const mid = segments[j]!.type === 'dialogue';
      if (y <= a + 1e-6) lo = Math.max(lo, mid && y > a - 2 * SNAP.maxExtend ? (y + a) / 2 : y);
      if (x >= b - 1e-6) hi = Math.min(hi, mid && x < b + 2 * SNAP.maxExtend ? (b + x) / 2 : x);
    });
    return [[Math.round(Math.min(lo, a) * 1000) / 1000, Math.round(Math.max(hi, b) * 1000) / 1000] as [number, number]];
  });
}
