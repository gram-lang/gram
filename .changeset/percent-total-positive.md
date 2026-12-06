---
"@gram-lang/kitchen": patch
---

**Kitchen**: The `percentTerm` reason of `INVALID_QUANTITY` no longer suggests a total that is not positive (`@milk{0,5%-0,75 l}` suggested `-0.75 l`), so its quick fix no longer turns the quantity into one that does not parse.
