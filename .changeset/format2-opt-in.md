---
"@gram-lang/kitchen": minor
"@gram-lang/modules": minor
"@gram-lang/cli": minor
---

**Format**: an experimental format 2 of the compiled and analyzed JSON can be tried ahead of Gram 2.0 (RFC #535); its shape may still change in a minor release:
  - `gram build --format 2` writes it, imported modules included (`1`, the default, stays the stable format).
  - `compile2()` from `@gram-lang/kitchen/format2` compiles a recipe straight to format 2.
  - `compileComposedGraph2()` from `@gram-lang/modules/format2` runs the whole pipeline of a recipe with `@use` and returns it in format 2.
