---
"@gram-lang/analyzer": patch
---

**Analyzer**: With mass standardization turned off, a percentage of an ingredient already written in a unit of mass (`@water{65% @&flour}` with `@flour{500 g}`) is now resolved instead of raising a false `RELATIVE_QUANTITY_UNKNOWN_MASS` warning; a target in volume or in pieces, which needs the ingredient database, still warns.
