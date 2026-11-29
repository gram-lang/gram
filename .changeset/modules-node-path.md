---
"@gram-lang/modules": minor
---

**Modules**: a new `@gram-lang/modules/node` entry point exports `resolveProjectPath()`, the `@use` path resolution and project confinement shared by the CLI and the language server, so both resolve and refuse paths exactly alike. It takes an optional `path` module, so Windows rules can be checked on any system with `path.win32`.
