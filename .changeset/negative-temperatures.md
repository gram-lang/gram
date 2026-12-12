---
"@gram-lang/parser": minor
"@gram-lang/language-server": minor
"gram-lang": minor
---

**Parser**: a temperature can be below zero:
  - A minus sign glued to the number makes an exact temperature (`^{-18°C}`, `^{−18°C}`, `^{-20 - -18°C}`), converted and validated like any other. It used to be read as words, without a warning.
  - A sign followed by a space (`^{- 18°C}`) still reads as words. Every other quantity stays unsigned.
  - **Convert to °C** / **Convert to °F** now rewrite a temperature whose result is below zero (`^{0°F}` → `^{-17.8°C}`), and the editors highlight the sign with its number and the dash of a range as an operator.
