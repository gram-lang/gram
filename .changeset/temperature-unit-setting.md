---
"@gram-lang/renderer": minor
"@gram-lang/cli": minor
"@gram-lang/docs": minor
---

**Nutrition & Rendering**: a new `temperatureUnit` view setting shows temperatures as written, in Celsius or in Fahrenheit:
  - The recipe and the run sheet convert with at most one decimal (`350°F` → `176.7 °C`); on screen, a tooltip gives the temperature as the recipe writes it.
  - `--temperature-unit source|celsius|fahrenheit` on `gram view`, `export`, `print`, `plan` and `cook`, with a `temperatureUnit` default in `.gram/config.yaml`.
  - A temperature range is now joined with an en dash in every view (`350–375 °F`), as written or converted.
  - New renderer exports: `describeTemperature`, `formatTemperatureRange`, `TEMPERATURE_UNITS`, `runSheetOptionsOf`, and a `unit` option on `formatTemperature`. The playground offers the setting under Display.
