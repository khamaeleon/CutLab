import { describe, expect, it } from 'vitest';
import { AUDIO_LEVELS, dbToGain, trimBreaths, PUNCH_IN, type Segment, type Utterance } from '../src/index';

const dlg = (id: string, a: number, b: number, extra: Partial<Segment> = {}): Segment => ({ id, type: 'dialogue', src: [a, b], ...extra } as Segment);
const u = (start: number, end: number, text = '대사'): Utterance => ({ start, end, text });

describe('trimBreaths', () => {
  it('splits a dialogue segment at silent gaps between lines', () => {
    const out = trimBreaths([dlg('s1', 10, 15)], [u(10.2, 11.5), u(12.6, 14.8)]);
    expect(out.map((s) => s.id)).toEqual(['s1', 's1-2']);
    expect(out[0].src).toEqual([10.08, 11.62]);
    expect(out[1].src).toEqual([12.48, 14.92]);
  });

  it('keeps short pauses inside one piece', () => {
    const out = trimBreaths([dlg('s1', 10, 15)], [u(10.2, 11.5), u(11.7, 14.8)]);
    expect(out).toHaveLength(1);
    expect(out[0].src).toEqual([10.08, 14.92]);
  });

  it('trims silence before the first and after the last line', () => {
    const out = trimBreaths([dlg('s1', 20, 26)], [u(21.5, 23)]);
    expect(out[0].src).toEqual([21.38, 23.12]);
  });

  it('punches in on later pieces of the same scene', () => {
    const out = trimBreaths([dlg('s1', 0, 9)], [u(0, 2), u(3, 5), u(6, 8.8)]);
    expect(out.map((s) => s.effect?.punch)).toEqual([undefined, PUNCH_IN, PUNCH_IN]);
  });

  it('does not punch in when the segment already has a zoom', () => {
    const out = trimBreaths([dlg('s1', 0, 6, { effect: { zoomTo: [0, 0, 100, 100] } })], [u(0, 2), u(3, 5.8)]);
    expect(out[1].effect).toEqual({ zoomTo: [0, 0, 100, 100] });
  });

  it('leaves narrate segments, silent dialogue and captioned (translated) lines alone', () => {
    const segs: Segment[] = [
      { id: 'n', type: 'narrate', src: [0, 5], narration: '내레이션' },
      dlg('quiet', 5, 8),
      dlg('foreign', 8, 13, { caption: '번역' }),
    ];
    const out = trimBreaths(segs, [u(8.1, 9), u(11, 12.9)]);
    expect(out).toEqual(segs);
  });

  it('moves sound effects and emphasis to the piece that contains them', () => {
    const out = trimBreaths(
      [dlg('s1', 10, 16, { sfx: [{ name: 'boom', at: 3.5 }], fx: [{ type: 'shake', at: 0.5 }] })],
      [u(10.2, 11.5), u(13, 15.8)],
    );
    expect(out[0].fx).toEqual([{ type: 'shake', at: 0.42 }]);
    expect(out[0].sfx).toBeUndefined();
    expect(out[1].sfx).toEqual([{ name: 'boom', at: 0.62 }]);
  });

  it('drops pieces too short to read', () => {
    const out = trimBreaths([dlg('s1', 0, 6)], [u(0.5, 0.6), u(2, 5)]);
    expect(out).toHaveLength(1);
    expect(out[0].src).toEqual([1.88, 5.12]);
  });
});

describe('audio levels', () => {
  it('keeps speech within 0~-6 dB and effects within -6~-12 dB', () => {
    expect(AUDIO_LEVELS.speechDb).toBeLessThanOrEqual(0);
    expect(AUDIO_LEVELS.speechDb).toBeGreaterThanOrEqual(-6);
    expect(AUDIO_LEVELS.sfxDb).toBeLessThanOrEqual(-6);
    expect(AUDIO_LEVELS.sfxDb).toBeGreaterThanOrEqual(-12);
  });
  it('converts dB to gain', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
  });
});
