// Web Audio engine: master bus (compressor + short synthetic reverb), two stems
// (lead / backing) so a miss can duck the lead, and small procedural SFX.
import { SongClock } from '../core/clock.js';

export class AudioEngine {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.9;
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -12; this.comp.ratio.value = 4;
    this.master.connect(this.comp).connect(c.destination);
    this.verb = c.createConvolver(); this.verb.buffer = this._impulse(1.4);
    this.verbGain = c.createGain(); this.verbGain.gain.value = 0.18;
    this.verb.connect(this.verbGain).connect(this.master);
    this.leadGain = c.createGain(); this.backGain = c.createGain(); this.sfxGain = c.createGain(); this.sfxGain.gain.value = 0.5;
    for (const g of [this.leadGain, this.backGain]) { g.connect(this.master); g.connect(this.verb); }
    this.sfxGain.connect(this.master);
    this.clock = new SongClock(c);
    this.sources = []; this.stems = null;
    this._noise = this._noiseBuf();
  }
  _impulse(sec) { const c = this.ctx, n = Math.floor(sec * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let s = 7 + ch; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; d[i] = ((s / 2147483647) * 2 - 1) * Math.pow(1 - i / n, 3.2); } } return b; }
  _noiseBuf() { const c = this.ctx, b = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  async unlock() { if (this.ctx.state !== 'running') await this.ctx.resume(); }
  /** stems: { lead?: AudioBuffer, back?: AudioBuffer } (an imported song is put in "back"). */
  setStems(stems) { this.stop(); this.stems = stems; }
  bufferFromMono(data, sr) { const b = this.ctx.createBuffer(1, data.length, sr); b.copyToChannel(data, 0); return b; }
  play(from = 0) {
    this.stop();
    const when = this.clock.start(from);
    for (const [name, buf] of Object.entries(this.stems || {})) {
      if (!buf) continue;
      const s = this.ctx.createBufferSource(); s.buffer = buf;
      s.connect(name === 'lead' ? this.leadGain : this.backGain);
      const offs = Math.max(0, from);
      if (from < 0) s.start(when - from, 0); else s.start(when, offs);
      this.sources.push(s);
    }
    this.leadGain.gain.cancelScheduledValues(0); this.leadGain.gain.value = 1;
  }
  stop() { for (const s of this.sources) { try { s.stop(); } catch {} } this.sources = []; this.clock.running = false; }
  async pause() { await this.ctx.suspend(); }
  async resume() { await this.ctx.resume(); }
  duckLead() { const g = this.leadGain.gain, now = this.ctx.currentTime; g.cancelScheduledValues(now); g.setTargetAtTime(0.12, now, 0.01); g.setTargetAtTime(1, now + 0.35, 0.12); }
  /** Soft tick on a hit (pitched by lane) — also the alignment check in autoplay. */
  tick(lane = 2, accent = false) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(), now = c.currentTime;
    o.type = 'triangle'; o.frequency.value = 1400 + lane * 160; g.gain.setValueAtTime(accent ? 0.22 : 0.12, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    o.connect(g).connect(this.sfxGain); o.start(now); o.stop(now + 0.06); }
  /** Miss: muted string "dud" — filtered noise + detuned low thump with random jitter. */
  miss() { const c = this.ctx, now = c.currentTime, n = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this._noise; n.playbackRate.value = 0.9 + Math.random() * 0.2; bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 2.5;
    g.gain.setValueAtTime(0.5, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    n.connect(bp).connect(g).connect(this.sfxGain); n.start(now); n.stop(now + 0.2);
    const o = c.createOscillator(), og = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(110, now); o.frequency.exponentialRampToValueAtTime(70, now + 0.12);
    og.gain.setValueAtTime(0.12, now); og.gain.exponentialRampToValueAtTime(0.0001, now + 0.14); o.connect(og).connect(this.sfxGain); o.start(now); o.stop(now + 0.15); }
  /** Scheduled metronome click at an absolute ctx time (calibration). */
  clickAt(when, accent) { const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = accent ? 1760 : 1320; g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.5, when + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
    o.connect(g).connect(this.master); o.start(when); o.stop(when + 0.08); }
}
