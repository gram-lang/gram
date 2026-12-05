---
"@gram-lang/cli": minor
---

**CLI**: a recipe's own `language:` frontmatter now wins over the project's `language:` setting when reading its units and quantities, in every command; the project setting remains the fallback, and still sets the language the CLI writes in.
