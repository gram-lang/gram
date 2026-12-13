---
"@gram-lang/kitchen": patch
"@gram-lang/analyzer": patch
---

: A recipe served as a range (`portions: 4-6`) keeps its range:
  - **Kitchen**: scaling multiplies both bounds (`4-6` scaled by 2 gives `8-12`) instead of keeping only the low bound (`8`).
  - **Analyzer**: the nutrition estimate leaves out the per-portion figures on a range instead of dividing by its low bound in silence; an explicit `portions` option still picks a count.
