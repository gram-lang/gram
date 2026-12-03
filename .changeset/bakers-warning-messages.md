---
"@gram-lang/analyzer": patch
"@gram-lang/kitchen": patch
---

**Analyzer & Kitchen**: Fixed the messages of the `NO_BAKERS_REFERENCE` and `INVALID_BAKERS_REFERENCE` warnings: they now describe what actually raises them, match the documented warning codes, and no longer tell editor and playground users to pass the CLI's `--bakers-reference=<id>` option.
