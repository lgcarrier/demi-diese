import { Highway } from './render/scene.js';
import { AudioEngine } from './audio/engine.js';
import { Input } from './input.js';
import { parseChart, chartToJSON } from './core/chart.js';
import { Judge, multiplierFor } from './core/judge.js';
import { demoChart, composeDemo } from './music/demoSong.js';
import { draftChart } from './analysis/draft.js';
import { midiToChart } from './analysis/midi.js';
import { toMono } from './analysis/analyzer.js';
import { t, applyI18n, setLang, getLang } from './i18n.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const store = { get(k, d) { try { const v = localStorage.getItem('dd.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('dd.' + k, JSON.stringify(v)); } catch {} } };

const hw = new Highway($('gl'), { quality: params.get('q') || 'high' });
hw.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
hw.speed = store.get('speed', 11); $('speed').value = hw.speed;
const audio = new AudioEngine();
audio.clock.inputOffset = store.get('inputOffsetMs', 0) / 1000;
audio.clock.visualOffset = store.get('visualOffsetMs', 0) / 1000;
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let reqId = 0; const pending = new Map();
worker.onmessage = (e) => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p(e.data); } };
const work = (msg, transfer = []) => new Promise((res) => { const id = ++reqId; pending.set(id, res); worker.postMessage({ ...msg, id }, transfer); });

const G = { mode: 'title', chart: null, judge: null, autoplay: false, ticks: false, autoIdx: 0, demoStems: null, errors: [], frames: 0, sections: null };
window.GAME = G;
G.stats = () => ({ mode: G.mode, autoplay: G.autoplay, songTime: +audio.clock.heard().toFixed(3), ctxState: audio.ctx.state, outputLatency: audio.clock.outputLatency,
  notes: G.chart?.notes.length || 0, score: G.judge?.score || 0, combo: G.judge?.combo || 0, counts: G.judge?.counts || null, frames: G.frames,
  drawCalls: hw.r.info.render.calls, triangles: hw.r.info.render.triangles, demoReady: !!G.demoStems });

function prepare(chartObj, sections) {
  const c = parseChart(chartObj);
  c.grid = c.map.grid((c.notes.at(-1)?.beat || 0) + (c.notes.at(-1)?.len || 0) + 16);
  G.chart = c; G.sections = sections || null; G.judge = new Judge(c.notes); G.autoIdx = 0;
  $('songTitle').textContent = c.meta.title + (c.meta.artist ? ' — ' + c.meta.artist : '');
  return c;
}
const demoSections = composeDemo().sections;
prepare(demoChart(), demoSections);

// ---------- screens ----------
const panels = ['title', 'pause', 'results', 'cal', 'editor'];
function show(name) { for (const p of panels) $(p).classList.toggle('hidden', p !== name); $('hud').classList.toggle('hidden', !(name === null || name === 'pause')); }
function setMode(m) { G.mode = m; }

async function start({ autoplay = false, ticks = false, stems } = {}) {
  await audio.unlock();
  G.autoplay = autoplay; G.ticks = ticks;
  G.judge = new Judge(G.chart.notes); G.autoIdx = 0;
  audio.setStems(stems ?? G.demoStems ?? {});
  audio.play(-1.6);
  $('autoTag').classList.toggle('hidden', !autoplay);
  setMode('play'); show(null);
}
G.start = start;
async function pause() { if (G.mode !== 'play') return; setMode('pause'); await audio.pause(); show('pause'); }
async function resume() { if (G.mode !== 'pause') return; show(null); await audio.resume(); setMode('play'); }
function restart() { if (audio.ctx.state === 'suspended') audio.ctx.resume(); start({ autoplay: G.autoplay, ticks: G.ticks, stems: audio.stems }); }
function toMenu() { audio.stop(); if (audio.ctx.state === 'suspended') audio.ctx.resume(); setMode('title'); show('title'); }
function finish() {
  setMode('results'); audio.stop();
  const j = G.judge, acc = j.accuracy;
  $('grade').textContent = acc >= 0.95 ? 'S' : acc >= 0.88 ? 'A' : acc >= 0.75 ? 'B' : acc >= 0.6 ? 'C' : 'D';
  $('resTable').innerHTML = [[t('score'), j.score.toLocaleString()], [t('accuracy'), (acc * 100).toFixed(1) + ' %'], [t('maxCombo'), j.maxCombo],
    [t('parfait'), j.counts.parfait], [t('super'), j.counts.super], [t('bien'), j.counts.bien], [t('rate'), j.counts.rate], [t('faux'), j.counts.faux]]
    .map(([a, b]) => '<tr><td>' + a + '</td><td>' + b + '</td></tr>').join('');
  show('results');
}

// ---------- feedback ----------
let judgTimer = 0;
function judgement(text, cls) { const el = $('judgement'); el.className = ''; void el.offsetWidth; el.textContent = text; el.className = 'show ' + cls; clearTimeout(judgTimer); }
function vignette() { const v = $('vignette'); v.classList.add('hit'); requestAnimationFrame(() => requestAnimationFrame(() => v.classList.remove('hit'))); }
function handleEvents() {
  for (const e of G.judge.drain()) {
    if (e.type === 'hit') { hw.onHit(e.lane, e.note, e.grade); judgement(t(e.grade), e.grade); if (G.ticks) audio.tick(e.lane, e.note.qt); }
    else if (e.type === 'rate') { hw.onMiss(e.lane); audio.duckLead(); audio.miss(); vignette();
      judgement(e.reason === 'qt-manquant' ? t('qtMissing') : e.reason === 'qt-en-trop' ? t('qtExtra') : t('rate'), 'rate'); }
    else if (e.type === 'faux') { hw.flash[e.lane] = 0.5; audio.miss(); judgement(t('faux'), 'faux'); }
    else if (e.type === 'hold-casse') { audio.duckLead(); }
  }
}

// ---------- input ----------
const input = new Input({
  press(lane, qt, age) {
    hw.press[lane] = 1;
    if (G.mode === 'cal') return calPress(age);
    if (G.mode !== 'play' || G.autoplay) return;
    G.judge.press(lane, audio.clock.forInput() - age, qt);
  },
  release(lane, age) { if (G.mode === 'play' && !G.autoplay) G.judge.release(lane, audio.clock.forInput() - age); },
  any(code) { if (G.mode === 'cal') calPress(0); },
  command(code) {
    if (code === 'Escape' || code === 'KeyP') { if (G.mode === 'play') pause(); else if (G.mode === 'pause') resume(); }
    if (code === 'KeyR' && (G.mode === 'play' || G.mode === 'pause' || G.mode === 'results')) restart();
    if (code === 'Enter' && G.mode === 'title' && G.demoStems) start();
  },
  blur() { if (G.mode === 'play') pause(); },
});

// ---------- HUD ----------
const GROUPS = { 5: [3, 2], 7: [2, 2, 3], 9: [2, 2, 2, 3], 11: [3, 3, 3, 2], 13: [3, 3, 3, 2, 2] };
let lastMeterKey = '';
function hud(tNow) {
  const j = G.judge, c = G.chart;
  $('score').textContent = j.score.toLocaleString('fr-CA');
  const m = multiplierFor(j.combo); const me = $('mult'); me.textContent = '×' + m; me.className = 'mult m' + m;
  $('combo').textContent = j.combo; $('acc').textContent = (j.accuracy * 100).toFixed(1) + ' %';
  $('prog').style.width = Math.max(0, Math.min(100, (tNow / c.duration) * 100)) + '%';
  const beat = c.map.secToBeat(tNow - c.meta.offsetMs / 1000);
  const info = c.map.barInfo(Math.max(0, beat));
  const key = info.num + '/' + info.den;
  if (key !== lastMeterKey) {
    lastMeterKey = key; $('meterSig').textContent = key;
    const groups = GROUPS[info.num]; let html = '', k = 0;
    (groups || Array(info.num).fill(1)).forEach((g, gi) => { for (let i = 0; i < g; i++) html += '<i class="' + (i === 0 && gi > 0 && groups ? 'g' : '') + '" data-k="' + (k++) + '"></i>'; });
    $('meterDots').innerHTML = html;
  }
  const dots = $('meterDots').children;
  for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i === info.unitIndex && beat >= 0), dots[i].classList.toggle('bar', i === 0);
  $('bpm').textContent = Math.round(c.map.bpmAtBeat(Math.max(0, beat))) + ' BPM';
  if (G.sections) { let s = G.sections[0]; for (const x of G.sections) if (x.beat <= beat) s = x; $('section').textContent = s.name; } else $('section').textContent = '';
  $('qtHint').classList.toggle('on', input.qtHeld());
}

// ---------- calibration ----------
let cal = null;
async function calStart() {
  await audio.unlock();
  const now = audio.ctx.currentTime + 0.8, clicks = [];
  for (let i = 0; i < 12; i++) { clicks.push(now + i * 0.6); audio.clickAt(now + i * 0.6, i % 4 === 0); }
  cal = { clicks, deltas: [] }; $('calOut').textContent = '…';
}
function calPress(age) {
  if (!cal) return;
  const tc = audio.ctx.currentTime - age - audio.clock.outputLatency;
  let best = Infinity; for (const c of cal.clicks) if (Math.abs(tc - c) < Math.abs(best)) best = tc - c;
  if (Math.abs(best) < 0.25) cal.deltas.push(best);
  $('calOut').textContent = (best * 1000).toFixed(0) + ' ms';
  if (cal.deltas.length >= 8) {
    const d = [...cal.deltas].sort((a, b) => a - b), med = d[Math.floor(d.length / 2)];
    audio.clock.inputOffset = med; store.set('inputOffsetMs', Math.round(med * 1000)); $('inOff').value = Math.round(med * 1000);
    $('calOut').textContent = t('calDone') + ' : ' + Math.round(med * 1000) + ' ms';
    cal = null;
  }
}

// ---------- editor (import) ----------
const ed = { audioBuf: null, analysis: null, chartObj: null, source: null };
const log = (s) => { $('edLog').textContent = s + '\n' + $('edLog').textContent; };
const fields = () => ({ title: $('eTitle').value, bpm: +$('eBpm').value, offsetSec: +$('eOff').value / 1000, num: +$('eNum').value, den: +$('eDen').value, grid: +$('eGrid').value, minStrength: +$('eSens').value });
$('fAudio').onchange = async (e) => { const file = e.target.files[0]; if (!file) return; await audio.unlock();
  ed.audioBuf = await audio.ctx.decodeAudioData(await file.arrayBuffer()); $('eTitle').value = file.name.replace(/\.[^.]+$/, '');
  log(file.name + ' : ' + ed.audioBuf.duration.toFixed(1) + ' s, ' + ed.audioBuf.sampleRate + ' Hz'); };
$('fChart').onchange = async (e) => { const file = e.target.files[0]; if (!file) return;
  try { const obj = JSON.parse(await file.text()); parseChart(obj); ed.chartObj = obj; ed.source = 'json'; fillFrom(obj); log('Chart OK : ' + obj.notes.length + ' ' + t('notes')); } catch (err) { log('⚠ ' + err.message); } };
$('fMidi').onchange = async (e) => { const file = e.target.files[0]; if (!file) return;
  try { const obj = midiToChart(new Uint8Array(await file.arrayBuffer()), { title: file.name }); ed.chartObj = obj; ed.source = 'midi'; fillFrom(obj); log('MIDI → ' + obj.notes.length + ' ' + t('notes') + ', ' + obj.notes.filter((n) => n.p24 % 2).length + ' quarts de ton'); } catch (err) { log('⚠ ' + err.message); } };
function fillFrom(obj) { $('eBpm').value = obj.tempo[0].bpm; $('eOff').value = obj.meta.offsetMs || 0; $('eNum').value = obj.meter[0].num; $('eDen').value = obj.meter[0].den; $('eTitle').value = obj.meta.title; }
$('bAnalyze').onclick = async () => {
  if (!ed.audioBuf) return log(t('noAudio'));
  log(t('analyzing')); const mono = toMono(ed.audioBuf);
  const r = await work({ type: 'analyze', samples: mono, sampleRate: ed.audioBuf.sampleRate }, [mono.buffer]);
  ed.analysis = r.analysis; const tp = r.analysis.tempo;
  $('eBpm').value = tp.bpm; $('eOff').value = Math.round(tp.firstBeatSec * 1000);
  log(t('estTempo') + ' : ' + tp.bpm + ' BPM (' + t('conf') + ' ' + tp.confidence + ') — candidats : ' + tp.candidates.map((c) => c.bpm).join(', ') + '\n' + r.analysis.onsets.length + ' attaques, ' + r.analysis.onsets.filter((o) => o.p24 !== undefined).length + ' avec hauteur');
  draft();
};
function draft() { if (!ed.analysis) return log(t('noAudio')); ed.chartObj = draftChart(ed.analysis, fields()); ed.source = 'draft';
  log('Brouillon : ' + ed.chartObj.notes.length + ' ' + t('notes') + ', ' + ed.chartObj.notes.filter((n) => n.p24 % 2).length + ' quarts de ton'); }
$('bDraft').onclick = draft;
function currentChart() {
  if (ed.source === 'draft') draft();
  if (!ed.chartObj) return null;
  const o = structuredClone(ed.chartObj), f = fields();
  o.meta.title = f.title; o.meta.offsetMs = Math.round(f.offsetSec * 1000);
  if (o.tempo.length === 1) o.tempo[0].bpm = f.bpm;
  if (o.meter.length === 1) o.meter[0] = { beat: 0, num: f.num, den: f.den };
  return o;
}
async function edPlay(autoplay) { const o = currentChart(); if (!o) return log(t('noAudio')); try { prepare(o); } catch (err) { return log('⚠ ' + err.message); }
  start({ autoplay, ticks: autoplay, stems: ed.audioBuf ? { back: ed.audioBuf } : {} }); }
$('bEdPlay').onclick = () => edPlay(false); $('bEdAuto').onclick = () => edPlay(true);
$('bExport').onclick = () => { const o = currentChart(); if (!o) return; const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([chartToJSON(o)], { type: 'application/json' })); a.download = (o.meta.title || 'chart') + '.chart.json'; a.click(); };
$('bEdClose').onclick = () => { prepare(demoChart(), demoSections); show('title'); setMode('title'); };

// ---------- buttons ----------
$('bPlay').onclick = () => { prepare(demoChart(), demoSections); start(); };
$('bAuto').onclick = () => { prepare(demoChart(), demoSections); start({ autoplay: true }); };
$('bImport').onclick = () => { setMode('editor'); show('editor'); };
$('bCal').onclick = () => { setMode('cal'); show('cal'); $('inOff').value = Math.round(audio.clock.inputOffset * 1000); $('visOff').value = Math.round(audio.clock.visualOffset * 1000); };
$('bCalGo').onclick = calStart; $('bCalClose').onclick = () => { setMode('title'); show('title'); };
$('inOff').onchange = (e) => { audio.clock.inputOffset = +e.target.value / 1000; store.set('inputOffsetMs', +e.target.value); };
$('visOff').onchange = (e) => { audio.clock.visualOffset = +e.target.value / 1000; store.set('visualOffsetMs', +e.target.value); };
$('bResume').onclick = resume; $('bRestart').onclick = restart; $('bMenu').onclick = toMenu; $('bAgain').onclick = restart; $('bMenu2').onclick = toMenu;
$('bLang').onclick = () => setLang(getLang() === 'fr' ? 'en' : 'fr');
$('speed').oninput = (e) => { hw.speed = +e.target.value; store.set('speed', hw.speed); };
applyI18n();

// ---------- demo synthesis ----------
$('status').textContent = t('loading'); $('bPlay').disabled = $('bAuto').disabled = true;
work({ type: 'demo', sampleRate: 44100 }).then((r) => {
  G.demoStems = { lead: audio.bufferFromMono(r.lead, r.sampleRate), back: audio.bufferFromMono(r.back, r.sampleRate) };
  $('status').textContent = ''; $('bPlay').disabled = $('bAuto').disabled = false;
  if (params.get('autoplay') === '1') start({ autoplay: true });
});

// ---------- frame loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; G.frames++;
  input.pollGamepads();
  for (let l = 0; l < 5; l++) hw.press[l] = Math.max(input.down.has(l) ? 0.7 : 0, hw.press[l] - dt * 6);
  hw.qtGlow = input.qtHeld();
  let tv;
  if (G.mode === 'play' || G.mode === 'pause' || G.mode === 'results') {
    const tin = audio.clock.forInput();
    if (G.mode === 'play') {
      if (G.autoplay) {
        const ns = G.chart.notes;
        while (G.autoIdx < ns.length && ns[G.autoIdx].t <= tin) { const n = ns[G.autoIdx++]; G.judge.press(n.lane, n.t, n.qt); hw.press[n.lane] = 1; }
      }
      G.judge.update(tin); handleEvents(); hud(audio.clock.heard());
      if (audio.clock.heard() > G.chart.duration) finish();
    }
    tv = audio.clock.heard();
  } else {
    // attract loop on the title: the demo chart scrolls on a silent visual clock, auto-played
    tv = ((now / 1000) % (G.chart.duration + 2)) - 1;
    if (tv < (G._attractT ?? 1e9)) { G.judge = new Judge(G.chart.notes); G.autoIdx = 0; }
    G._attractT = tv;
    const ns = G.chart.notes;
    while (G.autoIdx < ns.length && ns[G.autoIdx].t <= tv) { const n = ns[G.autoIdx++]; G.judge.press(n.lane, n.t, n.qt); hw.press[n.lane] = 1; }
    G.judge.update(tv); for (const e of G.judge.drain()) if (e.type === 'hit') hw.onHit(e.lane, e.note, e.grade);
  }
  hw.render(tv, G.chart, G.judge, dt);
  requestAnimationFrame(frame);
}
addEventListener('error', (e) => G.errors.push(String(e.message)));
requestAnimationFrame(frame);
