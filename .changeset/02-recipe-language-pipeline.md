---
"@gram-lang/modules": minor
"@gram-lang/cli": minor
"@gram-lang/language-server": minor
---

**Modules, CLI & Language Server**: Separated recipe language from interface language on a single shared pipeline:
  - A recipe's `language:` frontmatter now always governs how its units and quantities are read, while the CLI and editor keep the reader's interface language for labels, views, and diagnostic links (`docUrlOf()`).
  - Added `compileComposedGraph()`, `resolveRecipeLanguage()`, and `findProjectRoot()` / `searchProjectRoot()` (`@gram-lang/modules/node`).
