const S = {
  fr: {
    tagline: 'jeu de rythme microtonal · 24 tons égaux', play: 'Jouer la démo', auto: 'Démo automatique', importer: 'Importer une chanson',
    calibrate: 'Calibrer la latence', lang: 'English', speed: 'Vitesse', paused: 'Pause', resume: 'Reprendre', restart: 'Recommencer', menu: 'Menu',
    results: 'Résultats', score: 'Score', combo: 'Combo', maxCombo: 'Combo max', accuracy: 'Précision', loading: 'Synthèse de la démo…',
    parfait: 'PARFAIT', super: 'SUPER', bien: 'BIEN', rate: 'RATÉ', faux: 'FAUX', qtMissing: 'QUART DE TON !', qtExtra: 'SANS QUART !',
    controls: 'Frettes : A S D F G (position physique — Q S D F G en AZERTY) · Quart de ton : tenir Espace ou Maj · Pause : Échap · Recommencer : R',
    calTitle: 'Calibration', calHelp: 'Appuie sur Espace (ou une frette) au moment exact de chaque clic. 12 clics.', calDone: 'Décalage d\'entrée mesuré', calStart: 'Commencer',
    visual: 'Décalage visuel (ms)', input: 'Décalage d\'entrée (ms)', close: 'Fermer',
    edTitle: 'Importer / préparer une chanson', audioFile: 'Fichier audio (WAV, MP3, OGG…)', chartFile: 'Chart JSON', midiFile: 'MIDI (optionnel)',
    analyze: 'Analyser l\'audio', draft: 'Générer le brouillon', playIt: 'Jouer', autoIt: 'Écouter en autoplay', exportIt: 'Exporter le JSON',
    bpm: 'BPM', offset: 'Décalage (ms)', meter: 'Mesure', grid: 'Grille (subdiv. par noire)', sens: 'Sensibilité', title: 'Titre',
    analyzing: 'Analyse en cours…', estTempo: 'Tempo estimé', conf: 'confiance', notes: 'notes', noAudio: 'Charge d\'abord un fichier audio.',
    edWarn: 'L\'analyse intégrée vise un brouillon : elle est fiable sur une piste de guitare isolée (stem), approximative sur un mix complet, et ne devine pas la mesure. Ajuste BPM, décalage et mesure, puis exporte.',
    section: 'Section', autoplayOn: 'AUTOPLAY',
  },
  en: {
    tagline: 'microtonal rhythm game · 24-tone equal temperament', play: 'Play the demo', auto: 'Autoplay demo', importer: 'Import a song',
    calibrate: 'Calibrate latency', lang: 'Français', speed: 'Speed', paused: 'Paused', resume: 'Resume', restart: 'Restart', menu: 'Menu',
    results: 'Results', score: 'Score', combo: 'Combo', maxCombo: 'Max combo', accuracy: 'Accuracy', loading: 'Synthesizing the demo…',
    parfait: 'PERFECT', super: 'GREAT', bien: 'GOOD', rate: 'MISS', faux: 'STRAY', qtMissing: 'QUARTER-TONE!', qtExtra: 'NO QUARTER!',
    controls: 'Frets: A S D F G (physical keys — Q S D F G on AZERTY) · Quarter-tone: hold Space or Shift · Pause: Esc · Restart: R',
    calTitle: 'Calibration', calHelp: 'Press Space (or any fret) exactly on each click. 12 clicks.', calDone: 'Measured input offset', calStart: 'Start',
    visual: 'Visual offset (ms)', input: 'Input offset (ms)', close: 'Close',
    edTitle: 'Import / prepare a song', audioFile: 'Audio file (WAV, MP3, OGG…)', chartFile: 'Chart JSON', midiFile: 'MIDI (optional)',
    analyze: 'Analyze audio', draft: 'Generate draft', playIt: 'Play', autoIt: 'Listen in autoplay', exportIt: 'Export JSON',
    bpm: 'BPM', offset: 'Offset (ms)', meter: 'Meter', grid: 'Grid (subdivisions per quarter)', sens: 'Sensitivity', title: 'Title',
    analyzing: 'Analyzing…', estTempo: 'Estimated tempo', conf: 'confidence', notes: 'notes', noAudio: 'Load an audio file first.',
    edWarn: 'The built-in analysis makes a draft: reliable on an isolated guitar stem, rough on a full mix, and it does not guess the meter. Adjust BPM, offset and meter, then export.',
    section: 'Section', autoplayOn: 'AUTOPLAY',
  },
};
let lang = (() => { try { return localStorage.getItem('dd.lang') || 'fr'; } catch { return 'fr'; } })();
export const t = (k) => S[lang][k] ?? k;
export const getLang = () => lang;
export function setLang(l) { lang = l; try { localStorage.setItem('dd.lang', l); } catch {} applyI18n(); }
export function applyI18n(root = document) { root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); }); document.documentElement.lang = lang; }
