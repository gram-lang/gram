---
"@gram-lang/i18n": patch
"@gram-lang/renderer": patch
---

**Renderer**: a `lang` written as a POSIX locale (`fr_FR`, `en_US.UTF-8`) or one that names no locale no longer makes `toHTML`, `toMarkdown`, `toText` or the run sheet throw a `RangeError`:
  - `fr_FR` now reads as `fr-FR`, French words included (it was English before).
  - A value that names no locale (`C`, a typo) falls back to English.
  - The new `localeOf(lang)` of `@gram-lang/i18n` gives the tag the renderer uses.
