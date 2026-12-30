// Turn an AnalysisResult into a draft chart using user-supplied BPM / offset / meter.
// The analyzer guesses; the human decides (BPM, meter and offset are always editable).
import { buildChart } from '../core/chart.js';
import { assignLanes } from '../core/microtone.js';

/**
 * @param {object} analysis AnalysisResult
 * @param {{bpm?:number, offsetSec?:number, num?:number, den?:number, grid?:number, minStrength?:number, title?:string, holdMinBeats?:number}} o
 *   grid = subdivisions per quarter note (2 = eighths, 4 = sixteenths)
 */
export function draftChart(analysis, o = {}) {
  const bpm = o.bpm ?? analysis.tempo.bpm;
  const offsetSec = o.offsetSec ?? analysis.tempo.firstBeatSec ?? 0;
  const num = o.num ?? 4, den = o.den ?? 4, grid = o.grid ?? 4, minStrength = o.minStrength ?? 0.12;
  const spb = 60 / bpm;
  const seen = new Set();
  const notes = [];
  for (const on of analysis.onsets) {
    if ((on.strength ?? 1) < minStrength) continue;
    const beat = Math.round(((on.t - offsetSec) / spb) * grid) / grid;
    if (beat < 0 || seen.has(beat)) continue;
    seen.add(beat);
    notes.push({ beat, p24: on.p24 !== undefined ? Math.round(on.p24) : undefined });
  }
  notes.sort((a, b) => a.beat - b.beat);
  // sustained notes: long gap + pitched → hold until shortly before the next note
  const holdMin = o.holdMinBeats ?? 1.5;
  for (let i = 0; i < notes.length; i++) {
    const gap = (notes[i + 1]?.beat ?? notes[i].beat) - notes[i].beat;
    if (gap >= holdMin && notes[i].p24 !== undefined) notes[i].len = gap - 1 / grid;
  }
  const laned = assignLanes(notes);
  return buildChart({
    meta: { title: o.title || 'Brouillon', artist: '', offsetMs: Math.round(offsetSec * 1000), generatedBy: analysis.source },
    tempo: [{ beat: 0, bpm }], meter: [{ beat: 0, num, den }], tuning: { edo: 24 }, notes: laned,
  });
}
