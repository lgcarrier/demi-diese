# Demi-Dièse

**▶ Jouer : https://lgcarrier.github.io/demi-diese/**

Moteur de départ pour un jeu de rythme à la Guitar Hero, dans le navigateur (Three.js + Web Audio), pensé pour la **guitare microtonale** : quarts de ton (24-TET), mesures composées (5/4, 7/8, 11/8…), changements de tempo et de mesure.

Inspiré par le math rock microtonal québécois. Le nom, la direction artistique, la musique de démo et le code sont originaux. Le jeu n'utilise ni le nom, ni le logo, ni les costumes, ni les enregistrements d'un groupe existant.

![Titre](docs/shots/01-titre.png)
![Jeu](docs/shots/02-jeu-autoplay.png)

## Lancer

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # tests unitaires (Vitest)
npm run build && npm run test:smoke   # test navigateur (Chrome + playwright-core)
```

Le test navigateur utilise `/usr/bin/google-chrome` par défaut (variable `CHROME=...` pour un autre chemin, `SHOTS=dossier` pour les captures).

Paramètres d'URL : `?autoplay=1` lance la démo automatique, et `?q=low` réduit la résolution.

## Contrôles

| Action | Clavier | Manette (disposition standard) |
|---|---|---|
| Frettes 1 à 5 | **A S D F G** (position physique, donc **Q S D F G** en AZERTY), ou 1 à 5 | A, B, X, Y, LB |
| Quart de ton (+50 ¢) | **tenir Espace** (ou Maj) | RB ou RT |
| Pause / reprendre | Échap ou P | Start |
| Recommencer | R | |

## Le design microtonal : « 5 frettes + quart de ton »

- **5 couloirs = contour mélodique au demi-ton.** Comme dans tous les jeux de guitare, le couloir indique la direction de la mélodie (plus grave à gauche, plus aigu à droite), et non la hauteur absolue.
- **Le quart de ton est un modificateur.** Une note dont la hauteur tombe sur un pas impair en 24-TET (par exemple fa+ ou si demi-bémol) s'affiche en **gemme hexagonale blanche avec un halo**. Il faut **tenir Espace** (le pouce) en appuyant sur la frette. Une gemme ronde se joue **sans** Espace. Une erreur de modificateur compte comme une note ratée (« QUART DE TON ! » ou « SANS QUART ! »).
- Pourquoi pas 9 ou 10 couloirs entrelacés ? C'est injouable sur un clavier à une main, et ça double la lecture visuelle. Avec un modificateur, la main reste en position et le pouce fait le travail de la frette microtonale. Le geste ressemble à un bend ou à un whammy.
- Le format de chart garde la hauteur réelle (`p24` ou `cents`). Un autre schéma de jeu (couloirs entrelacés, 7 couloirs, guitare MIDI microtonale) pourra donc être ajouté plus tard sans refaire les charts.
- Dans le décor, l'anneau de **24 segments** s'allume selon la classe de hauteur jouée. Les segments clairs correspondent aux quarts de ton.

## Ce que fait le moteur

- **Horloge audio** : le temps de la chanson vient de `AudioContext.currentTime` (`src/core/clock.js`). `requestAnimationFrame` ne fait que le lire. La pause appelle `ctx.suspend()`, ce qui fige l'horloge. Le moteur compense la latence de sortie (`outputLatency` et `baseLatency`) et l'âge des événements clavier (`event.timeStamp`).
- **Calibration** : 12 clics de métronome. La médiane de tes écarts devient le décalage d'entrée. Un décalage visuel est réglable à la main. Les deux sont enregistrés dans `localStorage`.
- **Jugement** (`src/core/judge.js`) : PARFAIT ±35 ms, SUPER ±70 ms, BIEN ±110 ms, au-delà RATÉ. Le multiplicateur monte d'un cran tous les 10 de combo, jusqu'à ×4. Les accords se jugent note par note. Les notes tenues donnent des points au prorata de la tenue. Une frappe hors note donne FAUX et casse le combo.
- **Retour quand on rate une note** : la piste de guitare s'éteint brièvement (la démo est rendue en deux pistes séparées), un son de corde étouffée joue, le couloir clignote en rouge, la caméra tremble légèrement (désactivé si « réduire les animations » est actif) et le bord de l'écran rougit.
- **Démo** : « Spirale de Pythagore », environ 55 s, synthétisée en JavaScript pur dans un Web Worker. Elle enchaîne 4/4, 7/8 (2+2+3), 5/4 et 11/8 (3+3+3+2), passe de 138 à 152 BPM et contient des accords, des notes tenues et des quarts de ton. La même partition génère l'audio et la chart (`src/music/`).
- **Rendu** : autoroute en shader (couloirs, reflet défilant, flash d'erreur), lignes de temps et de mesure, gemmes instanciées, étincelles, bloom (UnrealBloom), brouillard et ciel dégradé. Sur l'écran titre, la démo défile en mode attract.
- **HUD** : score, multiplicateur, précision, combo, section, BPM et **compteur de mesure groupé** (par exemple ●● ●● ●●● en 7/8).

## Format de chart

Voir [docs/CHART_FORMAT.md](docs/CHART_FORMAT.md). Exemple complet : [examples/spirale-de-pythagore.chart.json](examples/spirale-de-pythagore.chart.json).

## Importer tes chansons

Menu **Importer une chanson** :

1. Charge un **fichier audio** (le mix complet, qui servira pour la lecture).
2. Au choix :
   - **Analyser l'audio** : le moteur estime le tempo, détecte les attaques et la hauteur, puis génère un **brouillon** ;
   - charger une **chart JSON** ;
   - charger un **MIDI**. Le tempo, la métrique et les notes sont lus, et un pitch bend de +50 ¢ devient un quart de ton (plage de bend de ±2 demi-tons par défaut).
3. Ajuste **BPM**, **décalage (ms)**, **mesure** et **grille**, puis vérifie avec **Écouter en autoplay** : un tic sonne sur chaque note, ce qui permet d'entendre si la chart colle à la musique.
4. **Exporter le JSON**, puis le corriger à la main ou dans un futur éditeur.

### Ce que l'analyse intégrée sait faire, et ce qu'elle ne sait pas faire

| Fait bien | Limites |
|---|---|
| Attaques sur une piste de guitare isolée (moins de 25 ms d'erreur en test) | Sur un **mix complet** (batterie, basse, boucles), les attaques de batterie dominent et la chart suit le rythme plutôt que la guitare |
| Tempo constant (autocorrélation et ajustement par moindres carrés, moins de 0,1 BPM en test) | Ne suit **pas** les changements de tempo et donne parfois le double ou la moitié (les candidats sont affichés) |
| Hauteur monophonique en 24-TET (YIN, un quart de ton reconnu en test) | **Polyphonie** (accords, boucles superposées) : la hauteur détectée est peu fiable ou absente. Les couloirs suivent alors le contour |
| | **Ne devine pas la mesure** (7/8, 5/4…) ni le premier temps de la mesure : c'est toi qui les donnes |
| | Ne détecte pas les notes tenues avec précision (approximation par la durée avant la note suivante) |

L'analyseur est **remplaçable** : tout outil qui écrit un `AnalysisResult` (voir [docs/ANALYSIS_FORMAT.md](docs/ANALYSIS_FORMAT.md)) peut alimenter `draftChart()`, par exemple un script Python hors ligne avec librosa, madmom ou Basic Pitch, ou une transcription faite dans une station audionumérique (DAW).

### Comment préparer tes chansons (recommandé)

1. **Exporte des stems** : au minimum la **guitare seule** (sans effets temporels comme le délai et la réverbération, et idéalement sans boucles superposées) et le **mix complet**. Analyse le stem de guitare et joue le mix.
2. **Note le tempo exact et la carte des mesures** depuis ton DAW (par exemple « 0 : 7/8 à 138, mesure 9 : 5/4, mesure 15 : 11/8 à 152 »). C'est plus fiable que n'importe quelle détection.
3. **Commence l'export sur un temps fort**, ou note le décalage en ms du premier temps.
4. **Le mieux : exporte un MIDI de la partie de guitare** depuis le DAW, avec un pitch bend de ±50 ¢ pour les quarts de ton (plage de bend de ±2 demi-tons). L'import MIDI reprend alors le tempo, les mesures et les quarts de ton exactement.
5. Format audio : WAV ou FLAC à 44,1 ou 48 kHz pour l'analyse, OGG ou MP3 pour la lecture.

## Structure

```
src/core/       tempo.js (carte tempo/mesures) · chart.js (format v1) · judge.js · clock.js · microtone.js
src/music/      demoSong.js (partition 24-TET) · synth.js (rendu hors ligne)
src/analysis/   analyzer.js (flux spectral, tempo, YIN) · draft.js · midi.js · fft.js
src/render/     scene.js (Three.js)
src/audio/      engine.js (bus maître, stems, effets sonores)
src/main.js     états du jeu, HUD, calibration, éditeur d'import · src/worker.js
tests/unit/     temps, chart, jugement, analyse sur audio synthétique, MIDI
tests/smoke.mjs test navigateur
```

`window.GAME.stats()` expose l'état du jeu pour le débogage et les tests.

## Limites connues

- Les captures et le test navigateur ont été faits en rendu logiciel (SwiftShader). La fluidité n'a pas été mesurée sur un vrai GPU ni sur un téléphone.
- Pas encore de commandes tactiles, de touches remappables, de menu de réglages complet, d'éditeur visuel de chart, ni de chart en plusieurs difficultés.
- Aucune vraie manette n'a été testée : seul le code de la Gamepad API standard est en place.
- Le moteur n'utilise pas de `AudioWorklet` : la précision est celle de `currentTime` (quelques ms), ce qui suffit pour des fenêtres de ±35 ms.
- Le mixage de la démo synthétique est fonctionnel, pas « produit ».

Tous droits réservés. Le code est public pour consultation, mais aucune licence open source n'est accordée.
