---
"@gram-lang/language-server": minor
"gram-lang": minor
"@gram-lang/format": minor
---

**Language Server & Format**: Faster editing and French localization in VS Code:
  - Reuses the parsed AST across edits and formatting (`formatGram(source, { ast })`), cutting refresh time roughly in half on long recipes.
  - Localized VS Code extension commands, settings, and messages in French and English.
  - Published `@gram-lang/language-server/protocol` types and `listChanges()` in `@gram-lang/format`.

**Deprecated**
  - `@gram-lang/format`: `summarizeChanges` is removed in 2.0.0. Use `listChanges()` instead.
  - `@gram-lang/format`: `FormatterChanges.lowercasedIds` is removed in 2.0.0 (always `0` since the formatter preserves ingredient case).
