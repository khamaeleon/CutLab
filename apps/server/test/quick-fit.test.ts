import { describe, expect, it } from 'vitest';
import { segmentDuration, type Segment, type Utterance } from '@cutlab/core';
import { fitQuickSegments, QUICK_LIMITS } from '../src/ai/quick-fit';

const d = (id: string, a: number, b: number): Segment => ({ id, type: 'dialogue', src: [a, b] });
const n = (id: string, a: number, b: number): Segment => ({ id, type: 'narrate', src: [a, b], narration: '내레이션', caption: 'auto' });
const u = (start: number, end: number, text = '대사'): Utterance => ({ start, end, text });
const total = (s: Segment[]) => s.reduce((t, x) => t + segmentDuration(x), 0);

describe('바로 만들기 길이 보정', () => {
  it('긴 대사 구간은 대사가 가장 많이 들어가는 10초 안쪽 창으로 줄인다', () => {
    // 100~160초 구간: 앞은 드문드문, 130~139초에 대사가 몰려 있다
    const lines = [u(101, 102), u(115, 116), u(130, 132), u(132.5, 135), u(135.5, 138.8), u(150, 151)];
    const [seg] = fitQuickSegments([d('s1', 100, 160)], lines, 90);
    const [a, b] = (seg as Extract<Segment, { type: 'dialogue' }>).src;
    expect(b - a).toBeLessThanOrEqual(QUICK_LIMITS.maxDialogue + 1e-9);
    expect(a).toBeLessThanOrEqual(130);
    expect(b).toBeGreaterThanOrEqual(138.8);
  });

  it('참고 스타일이 정한 대사 장면 최대 길이를 따른다', () => {
    const lines = [u(101, 103), u(104, 106), u(107, 110)];
    const [seg] = fitQuickSegments([d('s1', 100, 112)], lines, 90, { maxDialogue: 5 });
    expect(segmentDuration(seg)).toBeLessThanOrEqual(5 + 1e-9);
    const [plain] = fitQuickSegments([d('s1', 100, 112)], lines, 90);
    expect(segmentDuration(plain)).toBeGreaterThan(5);
  });

  it('짧은 대사 구간은 앞뒤 공백만 다듬는다', () => {
    const [seg] = fitQuickSegments([d('s1', 10, 18)], [u(12, 15)], 90);
    expect((seg as Extract<Segment, { type: 'dialogue' }>).src).toEqual([11.7, 15.4]);
  });

  it('대사가 없는 긴 대사 구간은 앞부분만 남긴다', () => {
    const [seg] = fitQuickSegments([d('s1', 10, 70)], [], 90);
    expect(segmentDuration(seg)).toBe(QUICK_LIMITS.silentDialogue);
  });

  it('내레이션 구간은 최대 길이로 자른다', () => {
    const [seg] = fitQuickSegments([n('s1', 0, 30)], [], 90);
    expect(segmentDuration(seg)).toBe(QUICK_LIMITS.maxNarrate);
  });

  it('전체가 목표를 넘으면 훅과 마지막 내레이션은 두고 대사가 적은 본편 장면부터 뺀다', () => {
    const segs: Segment[] = [d('hook', 0, 8), n('n1', 20, 28)];
    const lines: Utterance[] = [u(0.5, 7.5)];
    for (let i = 0; i < 12; i++) {
      const a = 100 + i * 20;
      segs.push(d(`b${i}`, a, a + 10));
      // 짝수 장면은 대사가 꽉 차 있고, 홀수 장면은 앞뒤에 1초씩뿐이다
      if (i % 2 === 0) lines.push(u(a + 0.3, a + 9.6));
      else lines.push(u(a + 1, a + 2), u(a + 8, a + 9));
    }
    segs.push(n('end', 900, 908));
    const out = fitQuickSegments(segs, lines, 90);
    expect(total(out)).toBeLessThanOrEqual(90 * QUICK_LIMITS.overshoot + 1e-9);
    expect(out[0].id).toBe('hook');
    expect(out.at(-1)!.id).toBe('end');
    expect(out.some((s) => s.id === 'n1')).toBe(true);
    // 대사가 드문 장면이 먼저 빠지고, 대사가 꽉 찬 장면은 남는다
    const kept = out.filter((s) => s.id.startsWith('b')).map((s) => Number(s.id.slice(1)));
    const dropped = [...Array(12).keys()].filter((i) => !kept.includes(i));
    expect(dropped.length).toBeGreaterThan(0);
    expect(dropped.every((i) => i % 2 === 1) || kept.every((i) => i % 2 === 0)).toBe(true);
    // 순서는 그대로
    const ids = out.map((s) => s.id);
    expect(ids).toEqual(segs.map((s) => s.id).filter((id) => ids.includes(id)));
  });

  it('제2화처럼 AI가 433초를 고르면 목표 근처로 줄어든다', () => {
    const segs: Segment[] = [
      d('s1', 2906, 2919), n('s2', 0, 8), d('s3', 116, 178.7), d('s4', 736, 782), d('s5', 1017, 1045), d('s6', 1330, 1427.5),
      d('s7', 1542, 1592), d('s8', 1796, 1833.5), d('s9', 2032, 2080.9), d('s10', 2472, 2485.3), d('s11', 2644, 2665.6), n('s12', 2752, 2759),
    ];
    // 각 구간 안에 2초 간격으로 1.5초짜리 대사가 있다고 본다
    const lines: Utterance[] = [];
    for (const s of segs) if (s.type === 'dialogue') for (let t = s.src[0] + 0.5; t < s.src[1] - 1.5; t += 2) lines.push(u(t, t + 1.5));
    expect(total(segs)).toBeGreaterThan(400);
    const out = fitQuickSegments(segs, lines, 90);
    expect(total(out)).toBeLessThanOrEqual(90 * QUICK_LIMITS.overshoot + 1e-9);
    expect(total(out)).toBeGreaterThan(60);
    expect(out[0].id).toBe('s1');
    expect(out.at(-1)!.id).toBe('s12');
  });

  it('바로 만들기 상한(3분)을 주면 그 안의 장면은 빼지 않고, 넘을 때만 뺀다', () => {
    const segs: Segment[] = [d('hook', 0, 8)];
    const lines: Utterance[] = [u(0.5, 7.5)];
    for (let i = 0; i < 20; i++) { const a = 100 + i * 20; segs.push(d(`b${i}`, a, a + 9)); lines.push(u(a + 0.5, a + 8.5)); }
    // 8 + 20×9 = 188초 → 상한 180초를 넘으니 한 장면만 빠진다
    const out = fitQuickSegments(segs, lines, 90, { maxTotal: QUICK_LIMITS.quickMaxSec });
    expect(total(out)).toBeLessThanOrEqual(180 + 1e-9);
    expect(out).toHaveLength(segs.length - 1);
    // 150초짜리는 그대로
    const short = segs.slice(0, 16);
    expect(fitQuickSegments(short, lines, 90, { maxTotal: 180 })).toHaveLength(16);
  });

  it('기승전결 점검: 빠진 역할·순서·결말을 알려 준다', async () => {
    const { beatProblems } = await import('../src/ai/quick-fit');
    const b = (id: string, beat: string): Segment => ({ id, type: 'dialogue', src: [0, 1], beat } as Segment);
    expect(beatProblems([b('h', 'hook'), b('a', 'setup'), b('c', 'rise'), b('d', 'turn'), b('e', 'resolve')])).toEqual([]);
    expect(beatProblems([b('h', 'hook'), b('a', 'setup'), b('d', 'turn'), b('c', 'rise')])).toEqual([
      '본편에 결(resolve) 장면이 없습니다', '기→승→전→결 순서가 뒤섞였습니다', '마지막 대사 장면이 결(resolve)이 아닙니다',
    ]);
  });

  it('장면을 뺄 때 기승전결의 마지막 한 장면과 결말은 남긴다', () => {
    const beats = ['setup', 'rise', 'rise', 'rise', 'turn', 'rise', 'rise', 'resolve'];
    const segs: Segment[] = [d('hook', 0, 8)];
    const lines: Utterance[] = [u(0.5, 7.5)];
    beats.forEach((beat, i) => {
      const a = 100 + i * 20;
      segs.push({ ...d(`b${i}`, a, a + 10), beat } as Segment);
      // 기·전·결 장면은 대사가 드물어 먼저 빠질 후보지만, 하나뿐이라 남아야 한다
      if (beat === 'rise') lines.push(u(a + 0.3, a + 9.6));
      else lines.push(u(a + 1, a + 2));
    });
    const out = fitQuickSegments(segs, lines, 30);
    const kept = out.map((s) => ('beat' in s ? s.beat : undefined));
    for (const beat of ['setup', 'turn', 'resolve']) expect(kept).toContain(beat);
    expect(out.at(-1)!.id).toBe('b7');
    expect(out.length).toBeLessThan(segs.length);
  });
});
