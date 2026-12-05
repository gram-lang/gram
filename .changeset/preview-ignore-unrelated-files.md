---
"@gram-lang/cli": patch
---

**CLI**: While `gram view --serve` shows an error, it no longer renders the recipe again each time an unrelated file of its folder changes (an editor's swap or backup file, a hidden file): only a recipe or a YAML file, which may be the fix, still triggers a new render.
