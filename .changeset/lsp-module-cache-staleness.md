---
"@gram-lang/language-server": patch
---

**Language server**: Fixed stale yields of imported modules in the editor:
  - Editing a module now updates every open recipe that imports it through other modules, even when those in-between modules are closed (with `A -> B -> C`, an edit to `C` used to leave `A` scaled on the old yield of `B`).
  - A change to the ingredient database now measures imported modules again, and so does the database being read at startup: their yields no longer keep the masses of the previous database (or of none at all).
