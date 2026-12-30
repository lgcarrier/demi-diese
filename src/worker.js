// Heavy lifting off the main thread: demo synthesis and audio analysis.
import { renderDemo } from './music/synth.js';
import { analyzeAudio } from './analysis/analyzer.js';
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'demo') { const r = renderDemo(m.sampleRate); self.postMessage({ id: m.id, lead: r.lead, back: r.back, sampleRate: r.sampleRate }, [r.lead.buffer, r.back.buffer]); }
  if (m.type === 'analyze') { const r = analyzeAudio(m.samples, m.sampleRate); self.postMessage({ id: m.id, analysis: r }); }
};
