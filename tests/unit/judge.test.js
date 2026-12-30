import { describe, it, expect } from 'vitest';
import { Judge, multiplierFor, WINDOWS } from '../../src/core/judge.js';
import { parseChart } from '../../src/core/chart.js';

const chart = (notes) => parseChart({ format: 'demi-diese-chart', version: 1, tempo: [{ beat: 0, bpm: 60 }], meter: [{ beat: 0, num: 4, den: 4 }], notes });

describe('Judge', () => {
  it('grades by hit window', () => {
    const c = chart([{ beat: 1, lane: 0 }, { beat: 2, lane: 0 }, { beat: 3, lane: 0 }, { beat: 4, lane: 0 }]);
    const j = new Judge(c.notes);
    expect(j.press(0, 1.02).grade).toBe('parfait');
    expect(j.press(0, 2 - 0.06).grade).toBe('super');
    expect(j.press(0, 3.1).grade).toBe('bien');
    expect(j.press(0, 4 - WINDOWS.bien - 0.05).type).toBe('faux');
    j.update(4.5);
    expect(j.counts).toMatchObject({ parfait: 1, super: 1, bien: 1, rate: 1, faux: 1 });
    expect(j.combo).toBe(0);
  });
  it('requires the quarter-tone modifier exactly on quarter-tone notes', () => {
    const c = chart([{ beat: 1, lane: 2, p24: 139 }, { beat: 2, lane: 2, p24: 138 }]);
    const j = new Judge(c.notes);
    expect(j.press(2, 1, false)).toMatchObject({ type: 'rate', reason: 'qt-manquant' });
    expect(j.press(2, 2, true)).toMatchObject({ type: 'rate', reason: 'qt-en-trop' });
    const j2 = new Judge(c.notes);
    expect(j2.press(2, 1, true).type).toBe('hit');
    expect(j2.press(2, 2, false).type).toBe('hit');
  });
  it('builds combo and multiplier, scores chords per note', () => {
    const notes = []; for (let i = 0; i < 12; i++) notes.push({ beat: i + 1, lane: 0 }, { beat: i + 1, lane: 3 });
    const j = new Judge(chart(notes).notes);
    for (let i = 0; i < 12; i++) { j.press(0, i + 1); j.press(3, i + 1); }
    expect(j.combo).toBe(24); expect(j.maxCombo).toBe(24);
    expect(multiplierFor(24)).toBe(3);
    expect(j.score).toBe(100 * (9 * 1 + 10 * 2 + 5 * 3));
  });
  it('scores holds fully when sustained and partially when released early', () => {
    const c = chart([{ beat: 1, lane: 1, len: 2 }, { beat: 5, lane: 1, len: 2 }]);
    const j = new Judge(c.notes);
    j.press(1, 1); j.update(2); j.update(3.01);
    expect(j.drain().some((e) => e.type === 'hold-ok')).toBe(true);
    const s1 = j.score; expect(s1).toBe(100 + 50);
    j.press(1, 5); j.release(1, 5.5);
    expect(j.drain().some((e) => e.type === 'hold-casse')).toBe(true);
    expect(j.score - s1).toBe(100 * 1 + Math.round(50 * 0.25) * 1);
  });
  it('marks unplayed notes missed once the window passes', () => {
    const j = new Judge(chart([{ beat: 1, lane: 4 }]).notes);
    j.update(1.05); expect(j.counts.rate).toBe(0);
    j.update(1.2); expect(j.counts.rate).toBe(1);
    expect(j.accuracy).toBe(0);
  });
});
