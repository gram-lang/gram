---
"@gram-lang/kitchen": minor
"@gram-lang/renderer": minor
---

**Kitchen & Renderer**: a shopping list entry keeps the terms the author wrote, next to its total:
  - An entry whose total is made of several terms now carries `parts`, added up unit by unit: `@butter{1 cup + 2 tbsp}` then `@butter{1 tbsp}` give `19 tbsp` with `parts` `1 cup` and `3 tbsp`. An entry of a single term is unchanged.
  - `formatUsageQuantity(entry)` writes these terms as they are (`1 cup + 3 tbsp`), so structured data such as a Schema.org `recipeIngredient` can match what the recipe shows.
  - The shopping list, and `formatUsageQuantity(entry, { buying: true })`, still work out what to buy from the total: nothing changes in what a reader sees.
  - Scaling scales each term along with the total.
  - The new `termsToBuy(entry)` gives the terms to buy: an entry's total when it keeps its parts, or a usage's own terms.
