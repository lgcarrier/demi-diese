// Hit windows, scoring, combo, holds. Pure logic — no DOM, no audio.
export const WINDOWS = { parfait: 0.035, super: 0.07, bien: 0.11 }; // seconds, ± around the note
export const POINTS = { parfait: 100, super: 70, bien: 40 };
export const HOLD_POINTS_PER_BEAT = 25;

export function multiplierFor(combo) { return Math.min(4, 1 + Math.floor(combo / 10)); }

export class Judge {
  constructor(notes, { windows = WINDOWS } = {}) {
    this.notes = notes; this.w = windows;
    this.reset();
  }
  reset() {
    this.state = this.notes.map(() => ({ hit: false, missed: false, holding: false, holdDone: false, grade: null, delta: 0 }));
    this.score = 0; this.combo = 0; this.maxCombo = 0;
    this.counts = { parfait: 0, super: 0, bien: 0, rate: 0, faux: 0 };
    this.cursor = 0; this.events = [];
  }
  _emit(e) { this.events.push(e); return e; }
  _grade(abs) { return abs <= this.w.parfait ? 'parfait' : abs <= this.w.super ? 'super' : abs <= this.w.bien ? 'bien' : null; }
  /** Fret press at song time t (already latency-corrected). qtHeld = quarter-tone modifier held. */
  press(lane, t, qtHeld = false) {
    let best = -1, bestAbs = Infinity;
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t - t > this.w.bien) break;
      const s = this.state[i];
      if (s.hit || s.missed || n.lane !== lane) continue;
      const abs = Math.abs(n.t - t);
      if (abs <= this.w.bien && abs < bestAbs) { best = i; bestAbs = abs; }
    }
    if (best < 0) { // stray press: breaks combo lightly (no point loss)
      this.counts.faux++; this.combo = 0;
      return this._emit({ type: 'faux', lane, t });
    }
    const n = this.notes[best], s = this.state[best];
    if (n.qt !== !!qtHeld) { // wrong modifier: counts as a miss of that note
      s.missed = true; s.grade = 'rate'; this.counts.rate++; this.combo = 0;
      return this._emit({ type: 'rate', reason: n.qt ? 'qt-manquant' : 'qt-en-trop', note: n, lane, t });
    }
    const grade = this._grade(bestAbs);
    s.hit = true; s.grade = grade; s.delta = t - n.t; s.holding = n.len > 0;
    this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.counts[grade]++;
    this.score += POINTS[grade] * multiplierFor(this.combo);
    return this._emit({ type: 'hit', grade, delta: s.delta, note: n, lane, t });
  }
  /** Fret release: ends a hold early. */
  release(lane, t) {
    for (let i = Math.max(0, this.cursor - 8); i < this.notes.length; i++) {
      const n = this.notes[i], s = this.state[i];
      if (n.t > t) break;
      if (n.lane === lane && s.holding) {
        s.holding = false; s.holdDone = true;
        const frac = Math.min(1, Math.max(0, (t - n.t) / Math.max(1e-6, n.end - n.t)));
        this.score += Math.round(HOLD_POINTS_PER_BEAT * n.len * frac) * multiplierFor(this.combo);
        if (frac < 0.85) this._emit({ type: 'hold-casse', note: n, lane, t });
      }
    }
  }
  /** Advance time: marks notes that passed the window as missed and completes holds. */
  update(t) {
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i], s = this.state[i];
      if (n.t + this.w.bien >= t) break;
      if (!s.hit && !s.missed) {
        s.missed = true; s.grade = 'rate'; this.counts.rate++; this.combo = 0;
        this._emit({ type: 'rate', reason: 'trop-tard', note: n, lane: n.lane, t });
      }
    }
    for (let i = Math.max(0, this.cursor - 16); i < this.notes.length; i++) {
      const n = this.notes[i], s = this.state[i];
      if (n.t > t) break;
      if (s.holding && t >= n.end) {
        s.holding = false; s.holdDone = true;
        this.score += Math.round(HOLD_POINTS_PER_BEAT * n.len) * multiplierFor(this.combo);
        this._emit({ type: 'hold-ok', note: n, lane: n.lane, t });
      }
    }
    while (this.cursor < this.notes.length) {
      const s = this.state[this.cursor];
      if ((s.hit && !s.holding) || s.missed) this.cursor++; else break;
    }
  }
  drain() { const e = this.events; this.events = []; return e; }
  get accuracy() {
    const judged = this.counts.parfait + this.counts.super + this.counts.bien + this.counts.rate;
    if (!judged) return 1;
    return (this.counts.parfait + this.counts.super * 0.7 + this.counts.bien * 0.4) / judged;
  }
}
