# Format de chart `demi-diese-chart` v1

Fichier JSON. Les positions sont en **temps de noire** (« beats »), ce qui donne 3,5 temps pour une mesure de 7/8 et 5 pour une mesure de 5/4. C'est la carte de tempo qui les convertit en secondes. Le fichier est validé par `parseChart()` (`src/core/chart.js`), qui renvoie des erreurs lisibles en français.

```json
{
  "format": "demi-diese-chart",
  "version": 1,
  "meta": { "title": "Ma chanson", "artist": "", "offsetMs": 120, "audio": "ma-chanson.ogg" },
  "tuning": { "edo": 24 },
  "tempo": [ { "beat": 0, "bpm": 138 }, { "beat": 56, "bpm": 152 } ],
  "meter": [ { "beat": 0, "num": 7, "den": 8 }, { "beat": 28, "num": 5, "den": 4 } ],
  "notes": [
    { "beat": 0,   "lane": 0, "p24": 104 },
    { "beat": 0.5, "lane": 1, "p24": 107 },
    { "beat": 1,   "lane": 2, "cents": 5500, "len": 1.5 },
    { "beat": 3,   "lane": 0 }, { "beat": 3, "lane": 3, "qt": true }
  ]
}
```

| Champ | Sens |
|---|---|
| `meta.offsetMs` | Moment, dans le fichier audio, où tombe le temps 0 (en ms) |
| `tempo[]` | Changements de tempo `{beat, bpm}`. Le premier est ramené à `beat: 0` |
| `meter[]` | Changements de mesure `{beat, num, den}`, avec `den` parmi 1, 2, 4, 8, 16 ou 32. Ils servent aux lignes de mesure et au compteur, sans influencer le temps |
| `notes[].beat` | Position en noires, à partir de 0 |
| `notes[].lane` | Couloir de 0 à 4 |
| `notes[].len` | Durée d'une note tenue en noires (0 ou absent pour une note simple) |
| `notes[].p24` | Hauteur en pas de 24-TET au-dessus du MIDI 0, donc `p24 = midi × 2` (A4 = 138). Un pas **impair** est un quart de ton |
| `notes[].cents` | Alternative à `p24` : cents absolus au-dessus du MIDI 0 (`midi × 100`). Convertis en `p24 = cents / 50` |
| `notes[].qt` | Force la présence ou l'absence du modificateur de quart de ton. Par défaut, il est déduit de `p24` |

- **Accords** : plusieurs notes au même `beat` sur des couloirs différents.
- **Versions** : tout changement incompatible fera passer `version` à 2. `parseChart` refuse les versions inconnues.
