---
"@gram-lang/kitchen": patch
---

**Kitchen**: A range written in words is no longer silently misread, in any language:
  - `@eggs{2 à 3}` (or `{2 to 3}`, `{2 bis zu 3}`) now raises `INVALID_UNIT` with the new reason `numberInUnit`: the `3` was left in the unit, never scaled or counted, and `data.suggestion` holds the range to write (`2-3`).
  - `~{25 à 30 min}` now raises `INVALID_DURATION` with the range written with `-` as `data.suggestion` (`25-30 min`), which the language server's quick fix writes in the braces, instead of an `INVALID_UNIT` on the word `à`.
  - Nothing is guessed: the quantity and the timer stay as written until the range is written with `-`.
