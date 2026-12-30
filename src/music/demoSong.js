// "Spirale de Pythagore" — original demo composition for Demi-Dièse.
// Written directly in 24-TET steps (p24 = MIDI*2). Odd p24 values are quarter-tones.
// The same event list feeds the synthesizer AND the chart, so they always agree.
import { buildChart } from '../core/chart.js';

// Lane → pitch tables per section (lane = semitone contour, odd p24 = quarter-tone).
const SCALES = {
  A: [104, 107, 110, 114, 117], // mi, fa+, sol, la, si− (si demi-bémol)
  B: [100, 103, 108, 111, 116], // ré, ré♯+, fa♯, sol+, la♯
  C: [116, 119, 122, 124, 127], // la♯, si+, do♯, ré, ré♯+
  D: [104, 107, 110, 114, 117],
};
// One token per meter unit (eighth notes for x/8, quarter notes for x/4).
// "-" rest · "2" lane 2 · "02" chord lanes 0+2 · "4~3" lane 4 held 3 units.
const SECTIONS = [
  { name: 'Intro', bpm: 138, num: 4, den: 4, scale: 'A', bars: [
    '- - - -', '0 - 0 -' ] },
  { name: 'A · 7/8', bpm: 138, num: 7, den: 8, scale: 'A', bars: [
    '0 - 2 1 0 3 4', '0 - 2 1 3 2 1', '0 - 2 1 0 3 4', '4~3 - - 2 1 0 -',
    '0 - 2 1 0 3 4', '0 - 2 1 3 2 1', '01 - 23 - 4 3 2', '0~5 - - - - - 1' ] },
  { name: 'B · 5/4', bpm: 138, num: 5, den: 4, scale: 'B', bars: [
    '0 2 1 3 2', '4 3 1 2 0', '02 - 13 - 4~1', '0 1 2 3 4',
    '4 2 3 1 2', '03~3 - - 1 0' ] },
  { name: 'C · 11/8', bpm: 152, num: 11, den: 8, scale: 'C', bars: [
    '0 2 4 0 2 4 1 3 1 3 2', '0 2 4 0 2 4 1 3 4 3 2', '0 2 4 0 2 4 1 3 1 3 2', '2~4 - - - 0 1 2 3 4 - -',
    '0 2 4 0 2 4 1 3 1 3 2', '14 - 03 - 2~5 - - - - - -' ] },
  { name: 'D · 7/8', bpm: 152, num: 7, den: 8, scale: 'D', bars: [
    '0 - 2 1 0 3 4', '0 - 2 1 3 2 1', '02 - 13 - 24 - 3', '0 1 2 3 4 3 2',
    '0 - 2 1 0 3 4', '01 - 2 3 34 - 4', '024~6 - - - - - -', '- - - - - - -' ] },
];

/** Expand the score into timed events in quarter-note beats. */
export function composeDemo() {
  const tempo = [], meter = [], events = [], sections = [];
  let beat = 0;
  for (const sec of SECTIONS) {
    const unit = 4 / sec.den;
    if (!tempo.length || tempo[tempo.length - 1].bpm !== sec.bpm) tempo.push({ beat, bpm: sec.bpm });
    meter.push({ beat, num: sec.num, den: sec.den });
    sections.push({ name: sec.name, beat, num: sec.num, den: sec.den, bpm: sec.bpm, bars: sec.bars.length, scale: sec.scale });
    for (const bar of sec.bars) {
      const toks = bar.trim().split(/\s+/);
      if (toks.length !== sec.num) throw new Error('bar length mismatch in ' + sec.name + ': ' + bar);
      toks.forEach((tok, k) => {
        if (tok === '-') return;
        const [lanesStr, holdStr] = tok.split('~');
        const len = holdStr ? Number(holdStr) * unit : 0;
        for (const ch of lanesStr) {
          const lane = Number(ch);
          events.push({ beat: beat + k * unit, lane, len, p24: SCALES[sec.scale][lane], section: sec.name, unit });
        }
      });
      beat += sec.num * unit;
    }
  }
  return { tempo, meter, events, sections, endBeat: beat };
}

export function demoChart() {
  const { tempo, meter, events } = composeDemo();
  return buildChart({
    meta: { title: 'Spirale de Pythagore', artist: 'Demi-Dièse (démo procédurale)', offsetMs: 0, audio: 'procedural:demo' },
    tempo, meter, tuning: { edo: 24 },
    notes: events.map((e) => ({ beat: e.beat, lane: e.lane, len: e.len, p24: e.p24 })),
  });
}
