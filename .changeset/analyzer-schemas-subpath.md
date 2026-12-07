---
"@gram-lang/analyzer": minor
---

**Analyzer**: `analyze()` no longer needs `zod` at runtime, so a bundle that only imports `analyze` (such as the playground) drops it:
  - Invalid options now throw a `TypeError` naming each key at fault, instead of a `ZodError`; the same options are accepted and refused, and unknown keys are still ignored.
  - `validateIngredientDatabase` and the zod schemas (`IngredientDataSchema`, `NutritionSchema`, `AnalyzerOptionsSchema`) are also available from the new `@gram-lang/analyzer/schemas` subpath. The root export keeps re-exporting them.
