---
"@gram-lang/modules": minor
"@gram-lang/language-server": minor
---

**Language Server**: Configurable linting and new writing checks:
  - Tune rules in `.gram/config.yaml` (`lint.rules`) or silence per step with `// gram-ignore CODE`.
  - Adds `LOST_INGREDIENT`, `MERGED_STEP_LINE`, `SUSPECT_INGREDIENT_NAME`, and `UNREAD_FRONTMATTER`, plus a quick fix to add unknown ingredients to `ingredients.yaml`.
  - Exposes the shared lint layer via the experimental `@gram-lang/modules/lint` entry point.
