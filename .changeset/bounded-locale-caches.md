---
"@gram-lang/i18n": patch
---

**i18n**: `localeOf` and `formatNumber` now keep at most 64 cached entries each, so a long-running language server, which reads the language tag while an author is still typing it, no longer grows them without bound.
