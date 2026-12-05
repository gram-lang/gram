---
"@gram-lang/format": minor
"@gram-lang/language-server": patch
---

**Format**: The formatter and the language server no longer parse the same document twice:
  - `formatGram(source, { ast })` takes the AST a caller already holds and skips its own parse, with the same output.
  - The language server parses a document once per edit instead of up to three times and formats from the AST it already has: on a long recipe, a refresh takes about half the time, formatting no longer waits on a parse, and a new scale, stock or baker's reference updates the views almost at once.
