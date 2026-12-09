---
"@gram-lang/kitchen": minor
"@gram-lang/analyzer": minor
"@gram-lang/modules": minor
---

**Kitchen, Analyzer & Modules**: the types now describe the compiled and analyzed JSON exactly, which lets the repository generate a JSON Schema from them:
  - Fields the compiled JSON leaves out when they have no value are now optional: `title` and `slug` of a result, `title` of a section, `unit` of a quantity part or ratio term, `backgroundTasks`, `metrics.*Breakdown`, and the titles of `DiffResult` and `SectionDelta`. With `strictNullChecks`, code that read them as `string | null` must also handle `undefined`, which the runtime already returned.
  - Kitchen's `PendingRatio` terms are typed with the new `PendingRatioTerm`.
  - The analyzer exports one analyzed type per kind of mention: `AnalyzedIngredientUsage`, `AnalyzedCookwareUsage`, `AnalyzedReferenceUsage` and `AnalyzedAlternativeGroup`, whose union is `AnalyzedUsage`; `Macros` is also exported from `@gram-lang/analyzer/nutrients`.
  - Modules adds `ComposedAnalyzedSection` and `ComposedAnalyzedCompilationResult`, the analyzed result of a composed recipe.
