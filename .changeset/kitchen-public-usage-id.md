---
"@gram-lang/kitchen": minor
"@gram-lang/analyzer": minor
---

**Kitchen & Analyzer**: Every mention of the compiled and analyzed JSON now carries a documented `usageId`, and every shopping entry a `usageIds`:
  - `usageId` ties a mention in a step's `content` to its entry in the section's `ingredients` or `cookware`; `usageIds` lists the mentions a shopping entry gathers.
  - The values hold within one compilation only: mentions are numbered in the order they are written, so they change with the recipe. Never store them.
  - They are written next to `_usageId` and `_usageIds`, with the same value. JSON written before 1.7, with only the old names, is still read as before by `analyze()` and `tokenKind()`.

**Deprecated**
  - Kitchen: `_usageId` on a mention and `_usageIds` on a shopping entry, removed in 2.0.0 (`json-internal-usage-ids`). Read `usageId` and `usageIds` instead.
