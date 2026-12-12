---
"@gram-lang/modules": patch
"@gram-lang/i18n": patch
"@gram-lang/kitchen": patch
---

**Modules, I18n & Kitchen**: Names that match built-in JavaScript object keys (`toString`, `constructor`, `__proto__`) no longer resolve to inherited values: an `@toString/` alias is now reported as not declared, and such words read as unknown units, time units, languages, or intermediate names.
