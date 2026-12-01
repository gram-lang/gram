---
"@gram-lang/modules": patch
"@gram-lang/cli": patch
"@gram-lang/language-server": patch
---

**Modules, CLI & Language Server**: Hardened `@use` paths across platforms — rejects backslashes (`MODULE_SPECIFIER_INVALID`) and null bytes, allows folders starting with `..` (e.g. `..notes/`), and confines editor `@use` completion to the project.
