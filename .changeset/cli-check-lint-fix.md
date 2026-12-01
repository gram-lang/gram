---
"@gram-lang/cli": minor
"@gram-lang/modules": minor
"@gram-lang/analyzer": minor
---

**CLI**: `gram check` now matches editor diagnostics and adds automation options:
  - `--fix` applies safe fixes in place (`~{15%min}` → `~{15 min}`, spaced composites, deprecated frontmatter keys, missing blank lines).
  - `--format json` outputs a versioned JSON report for CI and AI agents.
  - `--strict` now also flags ingredients missing from the database (use `--skip-db` to opt out).
