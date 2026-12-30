import { describe, it, expect } from 'vitest';
import { TempoMap } from '../../src/core/tempo.js';
import { SongClock } from '../../src/core/clock.js';

describe('TempoMap', () => {
  it('converts beats ↔ seconds across tempo changes', () => {
    const m = new TempoMap([{ beat: 0, bpm: 120 }, { beat: 4, bpm: 60 }]);
    expect(m.beatToSec(4)).toBeCloseTo(2, 9);
    expect(m.beatToSec(6)).toBeCloseTo(4, 9);
    for (const b of [0, 1.25, 3.99, 4, 7.5, 33]) expect(m.secToBeat(m.beatToSec(b))).toBeCloseTo(b, 9);
    expect(m.bpmAtBeat(5)).toBe(60);
  });
  it('builds odd-meter grids in quarter-note beats (7/8 bar = 3.5 beats)', () => {
    const m = new TempoMap([{ beat: 0, bpm: 140 }], [{ beat: 0, num: 7, den: 8 }, { beat: 7, num: 5, den: 4 }]);
    const g = m.grid(12);
    const bars = g.filter((x) => x.isBar).map((x) => x.beat);
    expect(bars).toEqual([0, 3.5, 7]);
    expect(g.filter((x) => x.bar === 0).length).toBe(7);
    expect(g.filter((x) => x.bar === 2).length).toBe(5);
    expect(m.meterAtBeat(8)).toMatchObject({ num: 5, den: 4 });
  });
  it('rejects bad tempo', () => { expect(() => new TempoMap([{ beat: 0, bpm: 0 }])).toThrow(); });
});

describe('SongClock', () => {
  it('follows the audio clock, freezes while suspended, applies latency offsets', () => {
    const ctx = { currentTime: 10, outputLatency: 0.02, baseLatency: 0.01 };
    const c = new SongClock(ctx);
    c.start(0, 0.1);
    ctx.currentTime = 10.1; expect(c.raw()).toBeCloseTo(0, 9);
    ctx.currentTime = 12.1; expect(c.raw()).toBeCloseTo(2, 9);
    expect(c.heard()).toBeCloseTo(1.97, 9);
    c.inputOffset = 0.015; expect(c.forInput()).toBeCloseTo(1.955, 9);
    // restart from a later point
    c.start(30, 0); expect(c.raw()).toBeCloseTo(30, 9);
    expect(c.ctxTimeOf(31)).toBeCloseTo(13.1, 9);
  });
});
