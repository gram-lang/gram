---
"@gram-lang/modules": patch
---

**Modules**: An `@use` refused before it is resolved (an absolute path, a backslash, an `https://` address) no longer turns every use of its binding into an "undefined reference" error: the binding is kept, as for a module that cannot be found, and the import itself carries the only diagnostics.
