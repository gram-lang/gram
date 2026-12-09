---
"@gram-lang/language-server": minor
"gram-lang": minor
---

**Language Server**: temperatures get their own editor tools:
  - Hovering a temperature shows it in the other scale (`^{180°C}` → `356 °F`), and unit completion inside `^{…}` offers only `°C` and `°F`.
  - Refactors **Convert to °C** / **Convert to °F**, and **Convert all temperatures in file** when two or more share a scale.
  - New `gram.temperatureUnit` setting: the previews follow it, and a temperature written in the other unit gets its conversion as an inlay hint. Left on `source`, it follows `temperatureUnit` in `.gram/config.yaml`.
