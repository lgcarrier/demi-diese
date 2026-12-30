// Tempo map + meter map. Positions in charts are expressed in quarter-note beats
// ("noires"), so a 7/8 bar is 3.5 beats long and a 5/4 bar is 5 beats long.

export class TempoMap {
  /** @param {{beat:number,bpm:number}[]} tempos  @param {{beat:number,num:number,den:number}[]} meters */
  constructor(tempos = [{ beat: 0, bpm: 120 }], meters = [{ beat: 0, num: 4, den: 4 }]) {
    if (!tempos.length) throw new Error('tempo map vide');
    this.tempos = [...tempos].sort((a, b) => a.beat - b.beat);
    if (this.tempos[0].beat !== 0) this.tempos.unshift({ beat: 0, bpm: this.tempos[0].bpm });
    for (const t of this.tempos) if (!(t.bpm > 0 && Number.isFinite(t.bpm))) throw new Error('bpm invalide: ' + t.bpm);
    // precompute segment start times in seconds
    let sec = 0;
    this.tempos.forEach((t, i) => {
      if (i > 0) { const p = this.tempos[i - 1]; sec += (t.beat - p.beat) * 60 / p.bpm; }
      t.sec = sec;
    });
    this.meters = [...(meters.length ? meters : [{ beat: 0, num: 4, den: 4 }])].sort((a, b) => a.beat - b.beat);
    if (this.meters[0].beat !== 0) this.meters.unshift({ beat: 0, num: 4, den: 4 });
  }
  beatToSec(beat) {
    let seg = this.tempos[0];
    for (const t of this.tempos) { if (t.beat <= beat) seg = t; else break; }
    return seg.sec + (beat - seg.beat) * 60 / seg.bpm;
  }
  secToBeat(sec) {
    let seg = this.tempos[0];
    for (const t of this.tempos) { if (t.sec <= sec) seg = t; else break; }
    return seg.beat + (sec - seg.sec) * seg.bpm / 60;
  }
  bpmAtBeat(beat) {
    let seg = this.tempos[0];
    for (const t of this.tempos) { if (t.beat <= beat) seg = t; else break; }
    return seg.bpm;
  }
  meterAtBeat(beat) {
    let m = this.meters[0];
    for (const x of this.meters) { if (x.beat <= beat + 1e-9) m = x; else break; }
    return m;
  }
  /** Bar lines and sub-beat ticks (in the meter's own unit, e.g. eighths in 7/8) up to endBeat. */
  grid(endBeat) {
    const out = [];
    let bar = 0;
    for (let i = 0; i < this.meters.length; i++) {
      const m = this.meters[i];
      const until = i + 1 < this.meters.length ? this.meters[i + 1].beat : endBeat;
      const unit = 4 / m.den; // length of one meter unit in quarter beats
      const barLen = m.num * unit;
      for (let b = m.beat; b < until - 1e-9; b += barLen) {
        for (let k = 0; k < m.num; k++) {
          const pos = b + k * unit;
          if (pos >= until - 1e-9 || pos > endBeat) break;
          out.push({ beat: pos, bar, unitIndex: k, isBar: k === 0, num: m.num, den: m.den });
        }
        bar++;
      }
    }
    return out;
  }
  /** Bar number / position within bar at a beat (for the HUD meter counter). */
  barInfo(beat) {
    const g = this._gridCache || (this._gridCache = this.grid(this.lastBeatHint || 2000));
    let lo = 0, hi = g.length - 1, idx = 0;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (g[mid].beat <= beat + 1e-6) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
    return g[idx] || { bar: 0, unitIndex: 0, num: 4, den: 4 };
  }
}
