// Built-in, dependency-free audio analyzer (runs in the browser or Node).
// It is deliberately replaceable: anything that produces an AnalysisResult (see
// docs/ANALYSIS_FORMAT.md) — e.g. an offline Python tool using librosa / Basic Pitch / madmom —
// can feed draftChart() instead.
//
// AnalysisResult = { version: 1, source, sampleRate, duration,
//   tempo: { bpm, confidence, firstBeatSec, candidates: [{bpm, score}] },
//   onsets: [{ t, strength, p24?, clarity? }] }
import { fft } from './fft.js';
import { hzToP24 } from '../core/microtone.js';

export const HOP = 512, FRAME = 2048;

/** Spectral-flux onset strength envelope (one value per hop). */
export function onsetEnvelope(x, sr) {
  const nFrames = Math.max(0, Math.floor((x.length - FRAME) / HOP) + 1);
  const env = new Float32Array(nFrames);
  const win = new Float64Array(FRAME); for (let i = 0; i < FRAME; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / FRAME);
  const re = new Float64Array(FRAME), im = new Float64Array(FRAME);
  let prev = new Float64Array(FRAME / 2), cur = new Float64Array(FRAME / 2);
  const maxBin = Math.min(FRAME / 2, Math.floor(8000 / (sr / FRAME)));
  for (let f = 0; f < nFrames; f++) {
    const o = f * HOP;
    for (let i = 0; i < FRAME; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; }
    fft(re, im);
    let flux = 0;
    for (let k = 1; k < maxBin; k++) {
      cur[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      const d = cur[k] - prev[k]; if (d > 0) flux += d;
    }
    env[f] = flux; [prev, cur] = [cur, prev];
  }
  return env;
}
// Time of envelope frame f. The flux rises when an attack enters the *end* of the window,
// so the attack is near the frame's end minus the hann half-width.
export const frameTime = (f, sr) => (f * HOP + FRAME * 0.75) / sr;

export function pickPeaks(env, sr, { delta = 0.35, wait = 0.06 } = {}) {
  const n = env.length; if (!n) return [];
  let max = 0; for (const v of env) max = Math.max(max, v);
  const e = Array.from(env, (v) => v / (max || 1));
  const peaks = []; let last = -Infinity;
  for (let i = 1; i < n - 1; i++) {
    let lmax = true; for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) if (e[k] > e[i]) { lmax = false; break; }
    if (!lmax) continue;
    let s = 0, c = 0; for (let k = Math.max(0, i - 16); k <= Math.min(n - 1, i + 4); k++) { s += e[k]; c++; }
    if (e[i] < s / c + delta * 0.3 || e[i] < 0.08) continue;
    const t = frameTime(i, sr);
    if (t - last < wait) continue;
    peaks.push({ t, strength: e[i] }); last = t;
  }
  return peaks;
}

/** Tempo by autocorrelation of the onset envelope, with a soft prior around 120 BPM. */
export function estimateTempo(env, sr, { min = 60, max = 200 } = {}) {
  const fps = sr / HOP, n = env.length;
  let mean = 0; for (const v of env) mean += v; mean /= n || 1;
  const e = Float64Array.from(env, (v) => v - mean);
  const cands = [];
  for (let bpm = min; bpm <= max; bpm += 0.5) {
    const lag = 60 * fps / bpm, l0 = Math.floor(lag), fr = lag - l0;
    let s = 0;
    for (let i = 0; i + l0 + 1 < n; i++) s += e[i] * (e[i + l0] * (1 - fr) + e[i + l0 + 1] * fr);
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    cands.push({ bpm, score: s * prior });
  }
  cands.sort((a, b) => b.score - a.score);
  const best = cands[0] || { bpm: 120, score: 0 };
  // phase: shift that maximizes envelope energy on the beat grid
  const lag = 60 * fps / best.bpm; let bestPh = 0, bestS = -Infinity;
  for (let ph = 0; ph < lag; ph += 0.5) {
    let s = 0; for (let t = ph; t < n; t += lag) s += env[Math.round(t)] || 0;
    if (s > bestS) { bestS = s; bestPh = ph; }
  }
  const top = cands.filter((c, i) => i === 0 || cands.slice(0, i).every((d) => Math.abs(d.bpm - c.bpm) > 3)).slice(0, 4);
  const conf = top.length > 1 ? Math.max(0, Math.min(1, 1 - top[1].score / (top[0].score || 1))) : 0;
  return { bpm: best.bpm, confidence: +conf.toFixed(3), firstBeatSec: frameTime(bestPh, sr), candidates: top.map((c) => ({ bpm: c.bpm, score: +c.score.toFixed(3) })) };
}

/** YIN monophonic f0 on one window. Returns { hz, clarity } or null. */
export function yin(x, start, sr, { size = 2048, fmin = 60, fmax = 1200, thresh = 0.15 } = {}) {
  if (start < 0 || start + size * 2 > x.length) return null;
  const maxTau = Math.min(size, Math.floor(sr / fmin)), minTau = Math.floor(sr / fmax);
  const d = new Float64Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) { let s = 0; for (let i = 0; i < size; i++) { const v = x[start + i] - x[start + i + tau]; s += v * v; } d[tau] = s; }
  let run = 0; const cm = new Float64Array(maxTau + 1); cm[0] = 1;
  for (let tau = 1; tau <= maxTau; tau++) { run += d[tau]; cm[tau] = d[tau] * tau / (run || 1); }
  let tau = -1;
  for (let t = minTau; t <= maxTau; t++) if (cm[t] < thresh) { while (t + 1 <= maxTau && cm[t + 1] < cm[t]) t++; tau = t; break; }
  if (tau < 0) return null;
  const a = cm[tau - 1] ?? cm[tau], b = cm[tau], c = cm[tau + 1] ?? cm[tau];
  const den = a - 2 * b + c, shift = den ? 0.5 * (a - c) / den : 0;
  return { hz: sr / (tau + shift), clarity: 1 - b };
}

/** Refine a coarse BPM with a least-squares fit of onset times to a beat grid
 *  (envelope lags are frame-quantized, ~±2 BPM at 120). Onsets may sit on half-beats. */
export function refineTempo(onsets, tempo) {
  if (onsets.length < 4) return tempo;
  const P = 60 / tempo.bpm, t0 = onsets[0].t;
  const pts = [];
  // index each onset from its local inter-onset interval so small BPM errors don't accumulate
  let n = 0, prev = t0; pts.push([0, t0]);
  for (const o of onsets.slice(1)) {
    const step = Math.round(((o.t - prev) / P) * 2) / 2;
    if (step <= 0) continue;
    if (Math.abs(o.t - prev - step * P) > P * 0.2) { prev = o.t; n += step; continue; }
    n += step; prev = o.t; pts.push([n, o.t]);
  }
  if (pts.length < 4) return tempo;
  const m = pts.length, sx = pts.reduce((a, p) => a + p[0], 0), sy = pts.reduce((a, p) => a + p[1], 0);
  const sxx = pts.reduce((a, p) => a + p[0] * p[0], 0), sxy = pts.reduce((a, p) => a + p[0] * p[1], 0);
  const den = m * sxx - sx * sx; if (!den) return tempo;
  const slope = (m * sxy - sx * sy) / den, icpt = (sy - slope * sx) / m;
  if (Math.abs(slope / P - 1) > 0.05) return tempo;
  const bpm = +(60 / slope).toFixed(2);
  let first = icpt; while (first - slope >= 0) first -= slope;
  return { ...tempo, bpm, firstBeatSec: +first.toFixed(4), refined: true };
}

/** Full analysis. x = mono Float32Array. */
export function analyzeAudio(x, sr, { pitch = true } = {}) {
  const env = onsetEnvelope(x, sr);
  const onsets = pickPeaks(env, sr);
  if (pitch) for (const o of onsets) {
    const r = yin(x, Math.floor((o.t + 0.03) * sr), sr);
    if (r && r.clarity > 0.6) { o.p24 = +hzToP24(r.hz).toFixed(2); o.clarity = +r.clarity.toFixed(2); }
  }
  return { version: 1, source: 'demi-diese/builtin-analyzer@1', sampleRate: sr, duration: x.length / sr, tempo: refineTempo(onsets, estimateTempo(env, sr)), onsets };
}

/** Downmix an AudioBuffer-like ({numberOfChannels, getChannelData}) to mono. */
export function toMono(buf) {
  const n = buf.length, out = new Float32Array(n), ch = buf.numberOfChannels;
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ch; }
  return out;
}
