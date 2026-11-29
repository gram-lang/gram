---
"@gram-lang/kitchen": patch
---

**Kitchen**: `@&flour` now finds an ingredient written earlier with other capitals (`@Flour{100 g}`), as the shopping list already merged them; until now it raised an `UNDEFINED_REFERENCE` error, which `gram format` (that lowercases ingredient names) then made vanish.
