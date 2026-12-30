// 24-TET helpers and the lane/modifier mapping.
// Pitch can be written in a chart as `p24` (24-TET steps above C-1 = MIDI 0, so p24 = midi*2)
// or as `cents` (absolute cents above MIDI 0, i.e. midi*100). Either converts to the other.

export const A4 = 440;
export const p24ToHz = (p24) => A4 * Math.pow(2, (p24 - 138) / 24); // A4 = MIDI 69 = p24 138
export const hzToP24 = (hz) => 138 + 24 * Math.log2(hz / A4);
export const centsToP24 = (c) => c / 50;
export const p24ToCents = (p) => p * 50;
export const isQuarterTone = (p24) => Math.abs(((Math.round(p24) % 2) + 2) % 2) === 1;

const NAMES_FR = ['do', 'do♯', 'ré', 'ré♯', 'mi', 'fa', 'fa♯', 'sol', 'sol♯', 'la', 'la♯', 'si'];
/** Human label: "ré𝄲" style. Half-sharp is written with "+" (𝄲 rarely renders in fonts). */
export function p24Name(p24) {
  const r = Math.round(p24), semis = Math.floor(r / 2), half = r % 2 !== 0;
  const name = NAMES_FR[((semis % 12) + 12) % 12];
  const oct = Math.floor(semis / 12) - 1;
  return name + (half ? '+' : '') + oct;
}

/**
 * The playable mapping ("5 frettes + quart de ton"):
 *  - 5 lanes, like a fret board, keyed by physical key position (works on QWERTY and AZERTY).
 *  - Notes whose pitch is a quarter-tone (odd 24-TET step) carry the modifier `qt`:
 *    the player must hold the quarter-tone key (Space / thumb) while pressing the fret.
 *  - Lane choice follows the melodic contour (see assignLanes) rather than absolute pitch,
 *    exactly like rhythm games do for guitars with more than 5 frets.
 */
export const LANES = 5;

/** Assign lanes from pitches: rank distinct semitone-classes inside a sliding window. */
export function assignLanes(notes, { window = 16 } = {}) {
  const out = notes.map((n) => ({ ...n }));
  for (let i = 0; i < out.length; i++) {
    const n = out[i];
    if (n.lane !== undefined && n.lane !== null) continue;
    if (n.p24 === undefined) { n.lane = i % LANES; continue; }
    const lo = Math.max(0, i - window / 2), hi = Math.min(out.length, i + window / 2);
    const semis = [...new Set(out.slice(lo, hi).filter((x) => x.p24 !== undefined).map((x) => Math.floor(Math.round(x.p24) / 2)))].sort((a, b) => a - b);
    const s = Math.floor(Math.round(n.p24) / 2);
    const rank = semis.indexOf(s);
    n.lane = semis.length <= 1 ? 2 : Math.round((rank / (semis.length - 1)) * (LANES - 1));
  }
  // chords: two notes at the same beat may not share a lane — push to the nearest free lane
  const byBeat = new Map();
  for (const n of out) { const k = n.beat; if (!byBeat.has(k)) byBeat.set(k, []); byBeat.get(k).push(n); }
  for (const group of byBeat.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => (a.p24 ?? 0) - (b.p24 ?? 0));
    const used = new Set();
    for (const n of group) {
      if (!used.has(n.lane)) { used.add(n.lane); continue; }
      for (let d = 1; d < LANES; d++) {
        const up = n.lane + d, dn = n.lane - d;
        if (up < LANES && !used.has(up)) { n.lane = up; break; }
        if (dn >= 0 && !used.has(dn)) { n.lane = dn; break; }
      }
      used.add(n.lane);
    }
  }
  return out;
}
