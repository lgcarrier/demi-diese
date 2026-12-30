import { describe, it, expect } from 'vitest';
import { analyzeAudio, yin } from '../../src/analysis/analyzer.js';
import { draftChart } from '../../src/analysis/draft.js';
import { parseChart } from '../../src/core/chart.js';
import { midiToChart } from '../../src/analysis/midi.js';
import { renderDemo } from '../../src/music/synth.js';
import { p24ToHz } from '../../src/core/microtone.js';

const SR = 22050;
function plucks(times, p24s, dur) {
  const x = new Float32Array(Math.ceil(dur * SR));
  times.forEach((t, k) => { const hz = p24ToHz(p24s[k % p24s.length]); const s = Math.floor(t * SR);
    for (let i = 0; i < 0.9 * SR && s + i < x.length; i++) x[s + i] += 0.5 * Math.exp(-i / SR * 9) * (Math.sin(2 * Math.PI * hz * i / SR) + 0.3 * Math.sin(4 * Math.PI * hz * i / SR)); });
  return x;
}

describe('analysis on synthetic audio', () => {
  it('finds onsets within 25 ms and the tempo of a 120 BPM pulse', () => {
    const times = []; for (let t = 0.5; t < 12; t += 0.5) times.push(t);
    const a = analyzeAudio(plucks(times, [110, 114, 117], 13), SR);
    expect(Math.abs(a.tempo.bpm - 120)).toBeLessThan(1.5);
    expect(a.onsets.length).toBe(times.length);
    for (let i = 0; i < times.length; i++) expect(Math.abs(a.onsets[i].t - times[i])).toBeLessThan(0.025);
  });
  it('detects a quarter-tone pitch (24-TET step 139 = A4 + 50 cents)', () => {
    const x = plucks([0.1], [139], 1);
    const r = yin(x, Math.floor(0.15 * SR), SR);
    expect(Math.abs(69 * 2 + 1 - 24 * Math.log2(r.hz / 440) - 138)).toBeLessThan(0.15);
    const a = analyzeAudio(plucks([0.2, 0.7], [139, 107], 1.5), SR);
    expect(a.onsets.map((o) => Math.round(o.p24))).toEqual([139, 107]);
  });
  it('drafts a playable chart from analysis with user BPM/offset/meter', () => {
    const times = []; for (let t = 1; t < 8; t += 0.25 * 60 / 100 * 2) times.push(t);
    const a = analyzeAudio(plucks(times, [104, 107, 110, 114], 9), SR);
    const chart = draftChart(a, { bpm: 100, offsetSec: 1, num: 7, den: 8, grid: 2 });
    const c = parseChart(chart);
    expect(c.notes.length).toBe(times.length);
    c.notes.forEach((n, i) => expect(n.beat).toBeCloseTo(i * 0.5, 6));
    expect(c.notes.some((n) => n.qt)).toBe(true);
    expect(chart.meter[0]).toEqual({ beat: 0, num: 7, den: 8 });
  });
  it('recovers most notes of the demo lead stem (monophonic-ish, odd meters)', () => {
    const d = renderDemo(SR);
    const a = analyzeAudio(d.lead, SR, { pitch: false });
    const truth = parseChart(JSON.parse(JSON.stringify((awaitDemo())))).notes;
    const times = [...new Set(truth.map((n) => n.t.toFixed(3)))].map(Number);
    let found = 0; for (const t of times) if (a.onsets.some((o) => Math.abs(o.t - t) < 0.04)) found++;
    expect(found / times.length).toBeGreaterThan(0.8);
  });
});

import { demoChart } from '../../src/music/demoSong.js';
function awaitDemo() { return demoChart(); }

describe('MIDI import', () => {
  it('reads tempo, 7/8 meter and pitch-bend quarter-tones', () => {
    const ev = [];
    const vlq = (v) => { const b = [v & 0x7f]; while ((v >>= 7)) b.unshift((v & 0x7f) | 0x80); return b; };
    ev.push(...vlq(0), 0xff, 0x51, 3, 0x09, 0x27, 0xc0); // 600000 us = 100 BPM
    ev.push(...vlq(0), 0xff, 0x58, 4, 7, 3, 24, 8);
    ev.push(...vlq(0), 0x90, 64, 100, ...vlq(480), 0x80, 64, 0);
    ev.push(...vlq(0), 0xe0, 0x00, 0x50, ...vlq(0), 0x90, 66, 100, ...vlq(960), 0x80, 66, 0); // bend +2048 = +50c
    ev.push(...vlq(0), 0xff, 0x2f, 0);
    const hdr = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
    const trk = [0x4d, 0x54, 0x72, 0x6b, 0, 0, (ev.length >> 8) & 255, ev.length & 255, ...ev];
    const chart = midiToChart(new Uint8Array([...hdr, ...trk]));
    expect(chart.tempo[0].bpm).toBeCloseTo(100, 3);
    expect(chart.meter[0]).toEqual({ beat: 0, num: 7, den: 8 });
    expect(chart.notes.map((n) => n.p24)).toEqual([128, 133]);
    expect(chart.notes[1].len).toBe(2);
    expect(parseChart(chart).notes[1].qt).toBe(true);
  });
});
