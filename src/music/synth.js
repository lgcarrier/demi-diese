// Pure-JS offline renderer for the demo track (deterministic, works in Node for tests).
// Returns two mono stems so the game can mute the lead on a miss, like the genre does.
import { TempoMap } from '../core/tempo.js';
import { p24ToHz } from '../core/microtone.js';
import { composeDemo } from './demoSong.js';

function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function addPluck(buf, sr, t0, dur, hz, gain, bright = 1) {
  const start = Math.floor(t0 * sr), n = Math.min(buf.length - start, Math.floor((dur + 0.35) * sr));
  const H = Math.max(1, Math.min(14, Math.floor(9000 / hz)));
  for (let h = 1; h <= H; h++) {
    const f = hz * h, w = 2 * Math.PI * f / sr, amp = gain / Math.pow(h, 1.05 - 0.25 * bright);
    const decay = 2.2 + h * 1.4, ph = h * 0.7;
    for (let i = 0; i < n; i++) {
      const tt = i / sr;
      const env = Math.exp(-decay * tt / (0.6 + dur)) * (tt > dur + 0.05 ? Math.exp(-(tt - dur - 0.05) * 18) : 1);
      buf[start + i] += amp * env * Math.sin(w * i + ph);
    }
  }
  const atk = Math.min(n, Math.floor(0.004 * sr));
  for (let i = 0; i < atk; i++) buf[start + i] *= i / atk;
}

export function renderDemo(sampleRate = 44100) {
  const song = composeDemo();
  const map = new TempoMap(song.tempo, song.meter);
  const endSec = map.beatToSec(song.endBeat) + 1.5;
  const N = Math.ceil(endSec * sampleRate);
  const lead = new Float32Array(N), back = new Float32Array(N);
  const rand = rng(24);
  const tmp = new Float32Array(N);
  for (const e of song.events) {
    const t = map.beatToSec(e.beat);
    const dur = e.len > 0 ? map.beatToSec(e.beat + e.len) - t : Math.min(0.28, map.beatToSec(e.beat + e.unit) - t);
    addPluck(tmp, sampleRate, t, dur, p24ToHz(e.p24), 0.22, 1);
    addPluck(tmp, sampleRate, t, dur, p24ToHz(e.p24 + 0.04), 0.08, 0.6); // slight chorus
  }
  for (let i = 0; i < N; i++) lead[i] = Math.tanh(tmp[i] * 2.4) * 0.42;
  const grid = map.grid(song.endBeat);
  const kick = (t, g) => { const s = Math.floor(t * sampleRate), n = Math.floor(0.35 * sampleRate); let ph = 0; for (let i = 0; i < n && s + i < N; i++) { const tt = i / sampleRate; const f = 45 + 110 * Math.exp(-tt * 28); ph += 2 * Math.PI * f / sampleRate; back[s + i] += g * Math.sin(ph) * Math.exp(-tt * 9); } };
  const snare = (t, g) => { const s = Math.floor(t * sampleRate), n = Math.floor(0.22 * sampleRate); let lp = 0; for (let i = 0; i < n && s + i < N; i++) { const tt = i / sampleRate; const nz = rand() * 2 - 1; lp += 0.5 * (nz - lp); back[s + i] += g * ((nz - lp) * 0.8 * Math.exp(-tt * 16) + 0.35 * Math.sin(2 * Math.PI * 190 * tt) * Math.exp(-tt * 22)); } };
  const hat = (t, g) => { const s = Math.floor(t * sampleRate), n = Math.floor(0.05 * sampleRate); let prev = 0; for (let i = 0; i < n && s + i < N; i++) { const nz = rand() * 2 - 1; back[s + i] += g * (nz - prev) * Math.exp(-i / sampleRate * 70); prev = nz; } };
  const groupStarts = (num) => num === 7 ? [0, 2, 4] : num === 5 ? [0, 3] : num === 11 ? [0, 3, 6, 9] : [0, 2];
  const startBeat = song.sections[1].beat;
  for (const g of grid) {
    const t = map.beatToSec(g.beat);
    if (g.beat < startBeat) { hat(t, 0.3); continue; } // count-in clicks
    hat(t, g.isBar ? 0.3 : 0.18);
    const gs = groupStarts(g.num);
    if (gs.includes(g.unitIndex)) kick(t, g.isBar ? 0.9 : 0.7);
    if (gs.some((x, i) => (gs[i + 1] ?? g.num) - 1 === g.unitIndex && g.unitIndex !== 0)) snare(t, 0.45);
  }
  for (const sec of song.sections) {
    const unit = 4 / sec.den;
    for (let b = 0; b < sec.bars; b++) {
      const bb = sec.beat + b * sec.num * unit;
      if (bb < startBeat) continue;
      const evs = song.events.filter((e) => e.beat >= bb && e.beat < bb + sec.num * unit);
      if (!evs.length) continue;
      const root = Math.min(...evs.map((e) => e.p24)) - 24;
      const t = map.beatToSec(bb), dur = map.beatToSec(bb + sec.num * unit) - t;
      addPluck(back, sampleRate, t, dur * 0.9, p24ToHz(root), 0.18, 0.3);
    }
  }
  const d1 = p24ToHz(80), d2 = p24ToHz(80 + 14 + 1);
  const d0 = map.beatToSec(startBeat);
  for (let i = Math.floor(d0 * sampleRate); i < N; i++) {
    const tt = i / sampleRate, env = Math.min(1, (tt - d0) / 3) * Math.min(1, (endSec - tt) / 2);
    back[i] += env * 0.035 * (Math.sin(2 * Math.PI * d1 * tt) + 0.6 * Math.sin(2 * Math.PI * d2 * tt) * (0.6 + 0.4 * Math.sin(tt * 0.7)));
  }
  for (let i = 0; i < N; i++) back[i] = Math.tanh(back[i] * 1.1) * 0.8;
  return { lead, back, sampleRate, duration: endSec };
}
