// Chart format "demi-diese-chart" v1 — see docs/CHART_FORMAT.md
import { TempoMap } from './tempo.js';
import { centsToP24, p24ToCents, isQuarterTone, LANES } from './microtone.js';

export const CHART_FORMAT = 'demi-diese-chart';
export const CHART_VERSION = 1;

export class ChartError extends Error {}

/** Validate + normalize a chart object (or JSON string). Returns a runtime chart. */
export function parseChart(input) {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  const err = (m) => { throw new ChartError(m); };
  if (!raw || typeof raw !== 'object') err('chart: objet attendu');
  if (raw.format !== CHART_FORMAT) err('chart.format doit être "' + CHART_FORMAT + '"');
  if (raw.version !== CHART_VERSION) err('chart.version non supportée: ' + raw.version);
  const meta = { title: 'Sans titre', artist: '', offsetMs: 0, ...(raw.meta || {}) };
  if (!Number.isFinite(meta.offsetMs)) err('meta.offsetMs doit être un nombre');
  const tempos = raw.tempo || [{ beat: 0, bpm: 120 }];
  const meters = raw.meter || [{ beat: 0, num: 4, den: 4 }];
  if (!Array.isArray(tempos) || !tempos.length) err('tempo: tableau non vide attendu');
  for (const m of meters) {
    if (!Number.isInteger(m.num) || m.num < 1 || m.num > 32) err('meter.num invalide: ' + m.num);
    if (![1, 2, 4, 8, 16, 32].includes(m.den)) err('meter.den invalide: ' + m.den);
  }
  const tuning = { edo: 24, ...(raw.tuning || {}) };
  if (tuning.edo !== 24 && tuning.edo !== 12) err('tuning.edo: 12 ou 24');
  const map = new TempoMap(tempos.map((t) => ({ ...t })), meters.map((m) => ({ ...m })));
  if (!Array.isArray(raw.notes)) err('notes: tableau attendu');
  const notes = raw.notes.map((n, i) => {
    if (!Number.isFinite(n.beat) || n.beat < 0) err('notes[' + i + '].beat invalide');
    if (!Number.isInteger(n.lane) || n.lane < 0 || n.lane >= LANES) err('notes[' + i + '].lane doit être 0..' + (LANES - 1));
    const len = n.len ?? 0;
    if (!(len >= 0)) err('notes[' + i + '].len invalide');
    let p24 = n.p24;
    if (p24 === undefined && Number.isFinite(n.cents)) p24 = centsToP24(n.cents);
    const qt = n.qt !== undefined ? !!n.qt : (p24 !== undefined && isQuarterTone(p24));
    const t = map.beatToSec(n.beat) + meta.offsetMs / 1000;
    const end = len > 0 ? map.beatToSec(n.beat + len) + meta.offsetMs / 1000 : t;
    return { id: i, beat: n.beat, lane: n.lane, len, p24, qt, t, end };
  }).sort((a, b) => a.t - b.t || a.lane - b.lane);
  notes.forEach((n, i) => (n.id = i));
  // chords: notes within 1 ms share a chord id
  let chord = 0;
  for (let i = 0; i < notes.length; i++) {
    if (i > 0 && Math.abs(notes[i].t - notes[i - 1].t) > 0.001) chord++;
    notes[i].chord = chord;
  }
  const lastBeat = notes.reduce((m, n) => Math.max(m, n.beat + n.len), 0);
  map.lastBeatHint = lastBeat + 32;
  return { meta, tuning, map, notes, raw, duration: (notes.length ? notes[notes.length - 1].end : 0) + 2 };
}

/** Build a serializable chart object. */
export function buildChart({ meta = {}, tempo, meter, notes, tuning = { edo: 24 } }) {
  return {
    format: CHART_FORMAT, version: CHART_VERSION,
    meta: { title: 'Sans titre', artist: '', offsetMs: 0, ...meta },
    tuning, tempo, meter,
    notes: notes.map((n) => {
      const o = { beat: +n.beat.toFixed(4), lane: n.lane };
      if (n.len) o.len = +n.len.toFixed(4);
      if (n.p24 !== undefined) o.p24 = Math.round(n.p24 * 100) / 100;
      if (n.qt !== undefined && n.p24 === undefined) o.qt = n.qt;
      return o;
    }),
  };
}

export const chartToJSON = (c) => JSON.stringify(c, null, 1);
export { p24ToCents };
