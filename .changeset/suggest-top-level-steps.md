---
"@gram-lang/cli": patch
---

**CLI**: `gram suggest` now reads the ingredients of steps written before any `##` section header, so a recipe without sections can be suggested (or excluded by `--without`); until now it never came up.
