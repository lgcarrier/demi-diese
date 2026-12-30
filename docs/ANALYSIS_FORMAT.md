# AnalysisResult v1 (pour brancher un meilleur analyseur)

`draftChart(analysis, { bpm, offsetSec, num, den, grid, minStrength })` accepte n'importe quel objet de cette forme :

```json
{
  "version": 1,
  "source": "mon-outil@1",
  "sampleRate": 44100,
  "duration": 182.4,
  "tempo": { "bpm": 138.0, "confidence": 0.6, "firstBeatSec": 0.42, "candidates": [{ "bpm": 138, "score": 1 }] },
  "onsets": [ { "t": 0.421, "strength": 0.9, "p24": 104.1, "clarity": 0.93 } ]
}
```

- `t` est en secondes dans le fichier audio. `strength` va de 0 à 1 (le brouillon filtre avec `minStrength`). `p24` est optionnel et peut être fractionnaire (le brouillon l'arrondit au quart de ton).
- Un script Python hors ligne (avec librosa pour les attaques et les temps, ou Basic Pitch pour les notes et les pitch bends) n'a qu'à écrire ce JSON. Pour un résultat exact, passe plutôt par l'**import MIDI**.
- L'analyseur intégré (`src/analysis/analyzer.js`) fonctionne par flux spectral et sélection de pics, autocorrélation du tempo affinée par moindres carrés, et YIN pour la hauteur. Il n'a aucune dépendance et tourne dans un Web Worker.
