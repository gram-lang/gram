---
"@gram-lang/kitchen": minor
"@gram-lang/analyzer": minor
---

**Kitchen & Analyzer**: the fields `analyze()` adds are now read on the analyzer's own types, and the JSON does not change:
  - New types `AnalyzedShoppingListItem`, `AnalyzedCompositeItem` and `AnalyzedShoppingEntry`; `AnalyzedCompilationResult.shopping_list` uses them, and kitchen exports `ConversionMethod`, the values of `conversionMethod`.
  - `normalizedMass`, `conversionMethod`, `isEstimate`, `purchasingMass` and `bakersPercentage` are deprecated on kitchen's `Usage`, `ShoppingListItem` and `CompositeItem`, which `compile()` never fills; they stay declared until 2.0.0.
  - `conversionMethod` on kitchen's types is now typed `ConversionMethod` instead of `string`.
  - `aggregateShoppingList`, `calculateNutrition` and `resolveContributingUsage` accept every entry of an analyzed shopping list.
