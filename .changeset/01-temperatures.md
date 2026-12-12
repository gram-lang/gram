---
"@gram-lang/parser": minor
"@gram-lang/kitchen": minor
"@gram-lang/analyzer": minor
"@gram-lang/modules": minor
"@gram-lang/renderer": minor
"@gram-lang/cli": minor
"@gram-lang/language-server": minor
"gram-lang": minor
---

**Parser, Kitchen, Renderer & CLI**: Display, convert, and edit temperatures in `°C` or `°F`, including below zero:
  - Added the `temperatureUnit` setting (`source`, `celsius`, `fahrenheit`) across all views, `.gram/config.yaml`, and `--temperature-unit` on `gram view`, `export`, `print`, `plan`, and `cook`, with source tooltips and en-dash ranges (`350–375 °F`).
  - Added below-zero temperature parsing (`^{-18°C}`, `^{-20 - -18°C}`), canonical `celsius` / `celsiusRange` fields on compiled temperatures, and Celsius comparison in `diffRecipes`.
  - Added editor hover conversion, `°C`/`°F` completion, quick-fix refactors (convert one or all temperatures), and `gram.temperatureUnit` inlay hints.
