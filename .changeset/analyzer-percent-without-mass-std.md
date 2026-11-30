---
"@gram-lang/analyzer": patch
---

**Analyzer**: With mass standardization turned off, a percentage of an ingredient already written in a unit of mass (`@water{65% @&flour}` with `@flour{500 g}`) is now worked out everywhere it is shown:
  - the section's ingredients show its amount instead of raising a false `RELATIVE_QUANTITY_UNKNOWN_MASS` warning; a target in volume or in pieces, which needs the ingredient database, still warns.
  - the shopping list buys that amount (`325 g`) instead of repeating the formula (`65% of flour`), and adds it to the other mentions of the ingredient in one line (`100 g` and `65% @&flour` give `425 g`); the same goes for a ratio the analyzer resolves and for an option of an alternative.
  - an ingredient caught in a circular reference is flagged once in the shopping list, not once per mention.
