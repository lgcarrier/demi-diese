// Audio-clock-driven song time. The AudioContext clock is the single source of truth;
// requestAnimationFrame only *reads* it. Pause = ctx.suspend() (the clock freezes).
export class SongClock {
  constructor(ctx) {
    this.ctx = ctx; this.t0 = 0; this.startAt = 0; this.running = false; this.rate = 1;
    this.inputOffset = 0;  // seconds: how late the player's presses are (from calibration)
    this.visualOffset = 0; // seconds: shift the highway to match what is heard
  }
  /** Output latency the browser reports (speaker path), used to align visuals with sound. */
  get outputLatency() { return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0); }
  /** Begin playback so that song time `from` happens `lead` s from now. Returns ctx time of song t=from. */
  start(from = 0, lead = 0.12) {
    this.startAt = from; this.t0 = this.ctx.currentTime + lead; this.running = true;
    return this.t0;
  }
  /** Song time as the audio clock sees it (what is being *rendered* now). */
  raw() { return this.running ? this.startAt + (this.ctx.currentTime - this.t0) * this.rate : this.startAt; }
  /** Song time as *heard* by the player: subtract speaker latency. Used for visuals. */
  heard() { return this.raw() - this.outputLatency - this.visualOffset; }
  /** Song time for judging an input that happened now. */
  forInput() { return this.raw() - this.outputLatency - this.inputOffset; }
  ctxTimeOf(songT) { return this.t0 + (songT - this.startAt) / this.rate; }
}
