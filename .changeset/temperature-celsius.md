---
"@gram-lang/kitchen": minor
"@gram-lang/analyzer": minor
"@gram-lang/modules": minor
---

**Parser & Kitchen**: every temperature with a number and a `°C` or `°F` unit now carries its value in Celsius:
  - New `celsius` (the middle of a range) and `celsiusRange` fields on compiled temperatures, rounded to 0.01 °C; left out for temperatures in words, without a known unit, or below zero.
  - New conversion helpers in `@gram-lang/kitchen`: `toCelsius`, `convertTemperature`, `roundTemperature`, `normalizeTemperatureUnit` and `temperatureCelsius`.
  - `diffRecipes` compares temperatures in Celsius, strictly: `^{180°C}` and `^{356°F}` are the same, `^{350°F}` and `^{180°C}` still differ.
  - `collectTemperatures` joins the step helpers of `@gram-lang/modules/lint`.
