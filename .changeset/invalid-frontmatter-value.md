---
"@gram-lang/kitchen": minor
"@gram-lang/modules": minor
---

**Frontmatter**: a new `INVALID_FRONTMATTER_VALUE` warning flags a known key whose value Gram cannot read (`portions: quatre`, `portions: 6 à 7`, a `densities` entry that is not `name:density`, a text key written as a list), with `data: { key }`; the value stays as written. An imported module's frontmatter is checked too, on its `@use` line, and the language server shows the warning on the key.
