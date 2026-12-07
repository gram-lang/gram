---
"@gram-lang/i18n": minor
---

**i18n**: Added two subpaths that never import each other, so a program that only computes quantities skips the UI dictionaries:
  - `@gram-lang/i18n/units`: units, durations, numbers, sums of quantities and category keys. `@gram-lang/kitchen` and `@gram-lang/analyzer` now import from it.
  - `@gram-lang/i18n/locales`: the `en` and `fr` dictionaries (`getDictionary`) and `fillTemplate`.
  - The root export is unchanged and still exports everything.

**Deprecated**
  - i18n: the `getAiLanguageInstruction` export of `@gram-lang/i18n`, removed in 2.0.0. Build the language instruction in your own prompt code; the CLI now keeps its own copy.
