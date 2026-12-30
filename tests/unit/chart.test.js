import { describe, it, expect } from 'vitest';
import { parseChart, buildChart, ChartError } from '../../src/core/chart.js';
import { demoChart, composeDemo } from '../../src/music/demoSong.js';
import { isQuarterTone, p24ToHz, hzToP24, assignLanes } from '../../src/core/microtone.js';

const base = (notes, extra = {}) => ({ format: 'demi-diese-chart', version: 1, tempo: [{ beat: 0, bpm: 120 }], meter: [{ beat: 0, num: 7, den: 8 }], notes, ...extra });

describe('chart parsing', () => {
  it('parses the built-in demo with odd meters, holds, chords and quarter-tones', () => {
    const c = parseChart(demoChart());
    const song = composeDemo();
    expect(c.notes.length).toBe(song.events.length);
    expect(c.notes.some((n) => n.qt)).toBe(true);
    expect(c.notes.some((n) => n.len > 0)).toBe(true);
    const chords = new Map(); for (const n of c.notes) chords.set(n.chord, (chords.get(n.chord) || 0) + 1);
    expect([...chords.values()].some((v) => v >= 3)).toBe(true);
    expect(c.raw.meter.map((m) => m.num + '/' + m.den)).toEqual(['4/4', '7/8', '5/4', '11/8', '7/8']);
    // notes are time-sorted
    for (let i = 1; i < c.notes.length; i++) expect(c.notes[i].t).toBeGreaterThanOrEqual(c.notes[i - 1].t);
  });
  it('computes times with offset and tempo, and quarter-tones from cents or p24', () => {
    const c = parseChart(base([{ beat: 2, lane: 1, cents: 6950 }, { beat: 1, lane: 0, p24: 138 }, { beat: 3, lane: 2, len: 1, qt: true }], { meta: { offsetMs: 100 } }));
    expect(c.notes[0]).toMatchObject({ lane: 0, qt: false });
    expect(c.notes[0].t).toBeCloseTo(0.6, 9);
    expect(c.notes[1]).toMatchObject({ lane: 1, p24: 139, qt: true });
    expect(c.notes[2].end - c.notes[2].t).toBeCloseTo(0.5, 9);
  });
  it('rejects malformed charts with readable errors', () => {
    expect(() => parseChart({ ...base([]), version: 9 })).toThrow(ChartError);
    expect(() => parseChart(base([{ beat: 0, lane: 7 }]))).toThrow(/lane/);
    expect(() => parseChart(base([{ beat: -1, lane: 0 }]))).toThrow(/beat/);
    expect(() => parseChart(base([], { meter: [{ beat: 0, num: 7, den: 6 }] }))).toThrow(/den/);
    expect(() => parseChart('{"format":"autre"}')).toThrow(/format/);
  });
  it('round-trips through buildChart / JSON', () => {
    const c1 = demoChart(); const c2 = JSON.parse(JSON.stringify(c1));
    expect(parseChart(c2).notes.length).toBe(parseChart(c1).notes.length);
    expect(buildChart({ tempo: [{ beat: 0, bpm: 90 }], meter: [{ beat: 0, num: 5, den: 4 }], notes: [{ beat: 0.3333333, lane: 0 }] }).notes[0].beat).toBe(0.3333);
  });
});

describe('24-TET helpers', () => {
  it('maps pitch ↔ Hz and flags odd steps as quarter-tones', () => {
    expect(p24ToHz(138)).toBeCloseTo(440, 6);
    expect(hzToP24(440 * Math.pow(2, 1 / 24))).toBeCloseTo(139, 6);
    expect(isQuarterTone(139)).toBe(true); expect(isQuarterTone(138)).toBe(false);
  });
  it('assigns lanes by contour and keeps chord notes on distinct lanes', () => {
    const notes = assignLanes([{ beat: 0, p24: 100 }, { beat: 0, p24: 101 }, { beat: 1, p24: 110 }, { beat: 2, p24: 120 }]);
    expect(notes[0].lane).not.toBe(notes[1].lane);
    expect(notes[3].lane).toBeGreaterThan(notes[2].lane);
  });
});
