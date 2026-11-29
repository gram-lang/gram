---
"@gram-lang/modules": minor
"@gram-lang/language-server": minor
---

**Modules & Language Server**: A new `@gram-lang/modules/node` entry point holds the `@use` path resolution and project confinement shared by the CLI and the language server, so both resolve and refuse paths exactly alike:
  - `resolveProjectPath()` resolves a specifier to a file inside the project. It takes an optional `path` module, so Windows rules can be checked on any system with `path.win32`.
  - `resolveProjectDir()` resolves the folder part of a specifier being typed, with the same confinement: the editor's `@use` path completion now uses it, and no longer lists folders outside the project, nor anything for an undeclared alias or a path holding a backslash or a null byte.
