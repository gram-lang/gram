---
"@gram-lang/kitchen": minor
"@gram-lang/analyzer": minor
"@gram-lang/renderer": minor
---

**Kitchen**: New `tokenKind(token, section)` tells what any token of a step or a section is (`ingredient`, `cookware`, `reference`, `alternative`, `timer`, `text`...), with no change to the compiled JSON:
  - It tells an ingredient from a piece of cookware even when both share an id (`@pan{1}` and `#pan`), which a lookup in `registry.cookware` gets wrong.
  - `isUsage(token)` recognizes any mention; unlike a check on `id`, it leaves out declarations (`->&dough`).
  - `Usage` is now a union of `IngredientUsage`, `CookwareUsage`, `ReferenceUsage` and `AlternativeGroup`. Reading its fields works as before, but an `interface ... extends Usage` must become a type intersection (`type MyUsage = Usage & { ... }`).
  - In `@gram-lang/analyzer`, `AnalyzedUsage` is now the type `Usage & AnalyzedMentionFields`, and `NutritionItem` also covers a composite parent (`NutritionComposite`).
  - In `@gram-lang/renderer`, `formatElement` reads the new `section` of its `RenderContext` the same way, so the views tell an ingredient from a piece of cookware sharing its id.

**Deprecated**
  - Kitchen: telling an ingredient mention from a cookware mention of the compiled JSON by its missing `type`, or by looking its id up in `registry.cookware`, removed in 2.0.0 (`json-mention-without-type`). Use `tokenKind(token, section)` from `@gram-lang/kitchen`; from 2.0.0 every mention carries its `type` (`"ingredient"` or `"cookware"`).
