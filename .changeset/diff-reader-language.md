---
"@gram-lang/analyzer": patch
"@gram-lang/cli": patch
---

**diff**: `gram diff` now writes ingredient amounts in the configured language, so in French `12 càs` no longer shows up as `3/4 cup`. `diffRecipes` takes an optional `{ lang }` for this.
