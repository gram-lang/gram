---
"@gram-lang/language-server": minor
"gram-lang": minor
"@gram-lang/analyzer": minor
"@gram-lang/format": minor
---

**Surfaces**: Clearer boundaries between packages, and the VS Code extension in French:
  - VS Code: the commands, settings and messages of the extension follow the display language of VS Code, in English or French.
  - Language server: the views protocol is published as types at `@gram-lang/language-server/protocol`, so a client no longer imports the server's sources.
  - Analyzer: `@gram-lang/analyzer/nutrients` exports the nutrition label rules (`saltFromSodium`, `kcalToKj`, `REFERENCE_INTAKES`, `referenceIntakePercent`), until now internal to the renderer.
  - Format: `listChanges` returns each rule that changed the source with its count, as data a tool writes in its own words.

**Deprecated**
  - Format: the `summarizeChanges` export of `@gram-lang/format`, removed in 2.0.0. Use `listChanges` and write the counts in your own words.
