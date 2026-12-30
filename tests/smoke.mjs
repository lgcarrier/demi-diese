// Browser smoke test: builds nothing, serves dist/ with "vite preview", drives Chrome via playwright-core.
// Usage: npm run build && npm run test:smoke   (CHROME=/path/to/chrome SHOTS=dir optional)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const SHOTS = process.env.SHOTS || 'qa-out';
const PORT = 4179;
mkdirSync(SHOTS, { recursive: true });
const fail = (m) => { console.error('SMOKE FAIL:', m); process.exitCode = 1; throw new Error(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// synthetic test song: plucks on eighth notes at 100 BPM, 7/8 phrasing, incl. quarter-tones
function wav() {
  const sr = 22050, dur = 10, x = new Float32Array(sr * dur), p24 = [104, 107, 110, 114, 117];
  for (let k = 0, t = 1; t < dur - 1; k++, t += 0.3) { const hz = 440 * Math.pow(2, (p24[k % 5] - 138) / 24), s = Math.floor(t * sr);
    for (let i = 0; i < sr * 0.8 && s + i < x.length; i++) x[s + i] += 0.4 * Math.exp(-i / sr * 8) * Math.sin(2 * Math.PI * hz * i / sr); }
  const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
  writeFileSync(SHOTS + '/test-song.wav', b);
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await sleep(2500);
const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist'] });
const results = [];
const ok = (name, cond, info = '') => { results.push({ name, pass: !!cond, info }); console.log((cond ? '✓ ' : '✗ ') + name + (info ? ' — ' + info : '')); if (!cond) process.exitCode = 1; };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('http://localhost:' + PORT + '/');
  await page.waitForFunction(() => window.GAME?.stats().demoReady, null, { timeout: 60000 });
  await sleep(2500);
  ok('title screen renders, demo synthesized', (await page.evaluate(() => GAME.stats().frames)) > 10);
  await page.screenshot({ path: SHOTS + '/01-titre.png' });

  await page.click('#bAuto');
  await page.waitForFunction(() => GAME.stats().songTime > 27.6, null, { timeout: 90000 });
  let s = await page.evaluate(() => GAME.stats());
  await page.screenshot({ path: SHOTS + '/02-jeu-autoplay.png' });
  ok('autoplay advances on the audio clock', s.mode === 'play' && s.ctxState === 'running', 't=' + s.songTime);
  ok('autoplay hits notes perfectly', s.counts.parfait > 50 && s.counts.rate === 0, JSON.stringify(s.counts));

  // pause freezes the clock
  await page.keyboard.press('Escape'); await sleep(300);
  const t1 = await page.evaluate(() => GAME.stats().songTime); await sleep(600);
  const t2 = await page.evaluate(() => GAME.stats().songTime);
  ok('pause freezes song time', t1 === t2 && (await page.evaluate(() => GAME.mode)) === 'pause', t1 + ' → ' + t2);
  await page.click('#bRestart'); await sleep(400);
  ok('restart rewinds', (await page.evaluate(() => GAME.stats().songTime)) < 1);
  await page.keyboard.press('Escape'); await page.click('#bMenu'); await sleep(200);

  // manual play: mash frets, expect judged misses/strays and miss feedback
  await page.click('#bPlay');
  await page.waitForFunction(() => GAME.stats().songTime > 5, null, { timeout: 30000 });
  for (let i = 0; i < 30; i++) { await page.keyboard.press(['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG'][i % 5]); await sleep(90); }
  s = await page.evaluate(() => GAME.stats());
  ok('manual input is judged', s.counts.faux + s.counts.rate + s.counts.parfait + s.counts.super + s.counts.bien > 5, JSON.stringify(s.counts));
  await page.keyboard.press('Escape'); await page.click('#bMenu');

  // import + analysis flow
  wav();
  await page.click('#bImport');
  await page.setInputFiles('#fAudio', SHOTS + '/test-song.wav');
  await page.waitForFunction(() => document.getElementById('edLog').textContent.includes('Hz'), null, { timeout: 15000 });
  await page.click('#bAnalyze');
  await page.waitForFunction(() => document.getElementById('edLog').textContent.includes('Brouillon'), null, { timeout: 60000 });
  const bpm = +(await page.inputValue('#eBpm'));
  ok('analysis estimates tempo of the test song (100 BPM, eighths)', Math.abs(bpm - 100) < 1.5 || Math.abs(bpm - 200) < 3, 'bpm=' + bpm);
  await page.click('#bEdAuto');
  await page.waitForFunction(() => GAME.stats().songTime > 3, null, { timeout: 30000 });
  s = await page.evaluate(() => GAME.stats());
  ok('drafted chart plays', s.notes > 15 && s.counts.parfait > 3, 'notes=' + s.notes);

  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  writeFileSync(SHOTS + '/smoke.json', JSON.stringify({ results, stats: s, errors }, null, 2));
} finally {
  await browser.close(); server.kill();
}
