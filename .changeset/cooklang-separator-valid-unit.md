---
"@gram-lang/kitchen": patch
---

**Kitchen**: The Cooklang separator hint of `INVALID_UNIT` is no longer given when the unit after the `%` does not start like a unit (`@milk{1/2 %' cup}`), so its quick fix no longer turns the quantity into one that does not parse (`{1/2 ' cup}`).
