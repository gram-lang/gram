---
"@gram-lang/kitchen": patch
"@gram-lang/renderer": patch
"@gram-lang/cli": patch
---

**Ingredients and cookware sharing a name**: an ingredient no longer passes for a piece of cookware with the same name (`@pan{1}` next to `#pan`), or the reverse.
  - The compiler no longer warns that two timers overlap on `#pan` when one of the steps only uses the ingredient `@pan`.
  - The recipe view and the run sheet write each mention as what it is: an ingredient in bold, cookware in italics.
  - `gram cook` lists each mention under the right heading, puts a group such as `#pan|#skillet` with the cookware, and no longer lists a declaration (`->&sauce`) as an ingredient.
