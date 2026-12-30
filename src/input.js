// Keyboard (by physical key code, so QWERTY and AZERTY share positions) + Gamepad.
export const FRET_CODES = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG'];
export const ALT_FRET_CODES = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'];
export const QT_CODES = ['Space', 'ShiftLeft', 'ShiftRight'];
// Standard gamepad: A B X Y LB = frets, RB or RT = quarter-tone
const PAD_FRETS = [0, 1, 2, 3, 4], PAD_QT = [5, 7];

export class Input {
  constructor(handlers) {
    this.h = handlers; this.down = new Set(); this.qt = false; this.pad = { frets: [false, false, false, false, false], qt: false };
    addEventListener('keydown', (e) => this._key(e, true));
    addEventListener('keyup', (e) => this._key(e, false));
    addEventListener('blur', () => { this.down.clear(); this.qt = false; this.h.blur?.(); });
  }
  fretOf(code) { let i = FRET_CODES.indexOf(code); if (i < 0) i = ALT_FRET_CODES.indexOf(code); return i; }
  qtHeld() { return this.qt || this.pad.qt; }
  _key(e, isDown) {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const age = Math.max(0, (performance.now() - e.timeStamp) / 1000); // event queue delay
    if (QT_CODES.includes(e.code)) { this.qt = isDown; e.preventDefault(); if (isDown && !e.repeat) this.h.any?.(e.code); return; }
    const lane = this.fretOf(e.code);
    if (lane >= 0) {
      e.preventDefault();
      if (e.repeat) return;
      if (isDown) { this.down.add(lane); this.h.press(lane, this.qtHeld(), age); }
      else { this.down.delete(lane); this.h.release(lane, age); }
      return;
    }
    if (isDown && !e.repeat) this.h.command?.(e.code, e);
  }
  pollGamepads() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const b = (i) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5);
      this.pad.qt = PAD_QT.some(b);
      PAD_FRETS.forEach((bi, lane) => {
        const now = b(bi);
        if (now && !this.pad.frets[lane]) { this.down.add(lane); this.h.press(lane, this.qtHeld(), 0); gp.vibrationActuator?.playEffect?.('dual-rumble', { duration: 25, strongMagnitude: 0.15, weakMagnitude: 0.3 }).catch?.(() => {}); }
        if (!now && this.pad.frets[lane]) { this.down.delete(lane); this.h.release(lane, 0); }
        this.pad.frets[lane] = now;
      });
      if (b(9) && !this._start) this.h.command?.('Escape'); this._start = b(9);
      break;
    }
  }
}
