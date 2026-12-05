---
"@gram-lang/docs": minor
---

**Playground**: The playground now reads a recipe's units in the language of its own frontmatter (`language:`) rather than the language of the interface, and compiles it through the same pipeline as the CLI and the editor, so warnings from imported modules come before the analyzer's, as they do everywhere else.
