---
"@gram-lang/analyzer": patch
---

**Analyzer**: A shopping list entry now reports the same `conversionMethod` as the ingredient in its section (`density`, `unit_weight`, `explicit`...) instead of a generic `estimate`. The summary (`relative`, `estimate` or `physical`) remains only when the quantities of an entry were converted in different ways.
