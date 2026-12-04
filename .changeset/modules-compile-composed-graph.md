---
"@gram-lang/modules": minor
---

**Modules**: new `compileComposedGraph()` runs the whole pipeline over a loaded module graph, in the same order for every integration:
  - Composes, compiles, applies an optional `scale` hook, tags the imported sections, then analyzes when `analyzer` options are given.
  - Resolves the recipe language once: the frontmatter's `language:`, else `recipeLanguageFallback` (your project setting), else none; `resolveRecipeLanguage()` is exported for the same rule elsewhere.
  - A real ingredient database entry always wins over a `--stock` import bound to the same name, and the database is passed through untouched when no stocked import adds an entry.
  - A failing `scale` hook is reported as `scaleError` instead of stopping the compilation.
