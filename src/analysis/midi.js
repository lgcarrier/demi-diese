// Minimal Standard MIDI File import → chart. Reads tempo, time signatures,
// note on/off and pitch bend (bend → cents, so a ±50-cent bend gives a quarter-tone).
import { buildChart } from '../core/chart.js';
import { assignLanes } from '../core/microtone.js';

export function parseMidi(bytes) {
  const d = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let p = 0;
  const u32 = () => (d[p++] << 24 | d[p++] << 16 | d[p++] << 8 | d[p++]) >>> 0;
  const u16 = () => (d[p++] << 8) | d[p++];
  const vlq = () => { let v = 0, b; do { b = d[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
  const tag = () => String.fromCharCode(d[p++], d[p++], d[p++], d[p++]);
  if (tag() !== 'MThd') throw new Error('MIDI: en-tête MThd manquant');
  const hl = u32(); const fmt = u16(), ntr = u16(), div = u16(); p += hl - 6;
  if (div & 0x8000) throw new Error('MIDI: division SMPTE non supportée');
  const tracks = [], tempos = [], meters = [];
  for (let t = 0; t < ntr && p < d.length; t++) {
    if (tag() !== 'MTrk') throw new Error('MIDI: piste invalide');
    const len = u32(), end = p + len; let tick = 0, status = 0;
    const notes = [], open = new Map(), bends = [];
    while (p < end) {
      tick += vlq();
      let st = d[p];
      if (st & 0x80) { p++; status = st; } else st = status;
      const type = st & 0xf0, ch = st & 0x0f;
      if (st === 0xff) { const mt = d[p++], ml = vlq();
        if (mt === 0x51) tempos.push({ tick, bpm: 60000000 / (d[p] << 16 | d[p + 1] << 8 | d[p + 2]) });
        if (mt === 0x58) meters.push({ tick, num: d[p], den: 1 << d[p + 1] });
        p += ml;
      } else if (st === 0xf0 || st === 0xf7) { p += vlq(); }
      else if (type === 0x90 || type === 0x80) { const key = d[p++], vel = d[p++];
        const k = ch * 128 + key;
        if (type === 0x90 && vel > 0) open.set(k, { tick, key, ch, vel });
        else if (open.has(k)) { const o = open.get(k); open.delete(k); notes.push({ ...o, dur: tick - o.tick }); }
      } else if (type === 0xe0) { const v = (d[p++] | (d[p++] << 7)) - 8192; bends.push({ tick, ch, v }); }
      else if (type === 0xc0 || type === 0xd0) p += 1; else p += 2;
    }
    p = end;
    tracks.push({ notes, bends });
  }
  return { format: fmt, ppq: div, tracks, tempos, meters };
}

export function midiToChart(bytes, { track, bendRange = 2, title = 'Import MIDI' } = {}) {
  const m = parseMidi(bytes);
  const ti = track ?? m.tracks.reduce((bi, t, i, a) => (t.notes.length > a[bi].notes.length ? i : bi), 0);
  const tr = m.tracks[ti];
  const bendAt = (tick, ch) => { let v = 0; for (const b of tr.bends) { if (b.ch === ch && b.tick <= tick) v = b.v; } return v; };
  const notes = tr.notes.sort((a, b) => a.tick - b.tick).map((n) => {
    const cents = n.key * 100 + (bendAt(n.tick, n.ch) / 8192) * bendRange * 100;
    const beat = n.tick / m.ppq, durB = n.dur / m.ppq;
    return { beat, p24: Math.round(cents / 50), len: durB >= 1 ? durB : 0 };
  });
  const tempo = (m.tempos.length ? m.tempos : [{ tick: 0, bpm: 120 }]).map((t) => ({ beat: t.tick / m.ppq, bpm: +t.bpm.toFixed(3) }));
  const meter = (m.meters.length ? m.meters : [{ tick: 0, num: 4, den: 4 }]).map((x) => ({ beat: x.tick / m.ppq, num: x.num, den: x.den }));
  return buildChart({ meta: { title, offsetMs: 0, generatedBy: 'midi-import' }, tempo, meter, notes: assignLanes(notes), tuning: { edo: 24 } });
}
