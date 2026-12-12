---
"@gram-lang/kitchen": minor
"@gram-lang/analyzer": minor
"@gram-lang/renderer": minor
"@gram-lang/modules": minor
---

**Kitchen, Analyzer & Modules**: Stabilized compiled and analyzed JSON contracts with official JSON Schemas (`conformance/schema/`), without changing the JSON output:
  - Added `tokenKind(token, section)` and `isUsage(token)` to distinguish ingredients from cookware even when both share an id (`@pan{1}` and `#pan`).
  - Added documented `usageId` on mentions and `usageIds` on shopping entries, with `mentionCopies()` and `alignCopies()` to keep step copies in sync.
  - Tightened TypeScript types to match the JSON output (`Usage` is now a union, omitted fields are optional, and analysis fields move to `@gram-lang/analyzer` types such as `AnalyzedUsage` and `AnalyzedShoppingEntry`).

**Deprecated**
  - `@gram-lang/kitchen`: Telling an ingredient mention from a cookware mention by its missing `type` or via `registry.cookware` (`json-mention-without-type`) is removed in 2.0.0. Use `tokenKind(token, section)`; from 2.0.0 every mention carries `type: "ingredient"` or `"cookware"`.
  - `@gram-lang/kitchen`: `_usageId` on a mention and `_usageIds` on a shopping entry (`json-internal-usage-ids`) are removed in 2.0.0. Read `usageId` and `usageIds` instead.
  - `@gram-lang/kitchen`: Analysis fields (`normalizedMass`, `conversionMethod`, `isEstimate`, `purchasingMass`, `bakersPercentage`) on `Usage`, `ShoppingListItem`, and `CompositeItem` are removed in 2.0.0. Read them on `@gram-lang/analyzer` types (`AnalyzedUsage`, `AnalyzedShoppingListItem`, `AnalyzedCompositeItem`, `AnalyzedShoppingEntry`).
  - `@gram-lang/renderer` & `@gram-lang/analyzer`: Reading an alternative group typed `"group"` is removed in 2.0.0. Type alternative groups `"alternative"`.
