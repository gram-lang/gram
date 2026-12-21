---
"@gram-lang/kitchen": minor
"@gram-lang/renderer": minor
"@gram-lang/language-server": minor
"@gram-lang/i18n": minor
"gram-lang": minor
---

: A recipe served as a range (`portions: 6-7`) can be scaled to a number of portions, counted as the portions guaranteed:
  - **Kitchen**: new helpers on a `portions` count: `guaranteedPortionsFactor()` gives the factor for at least N portions (N divided by the low bound of a range), `scaleFrontmatterCount()` scales a count, `wholePortions()` gives what a view shows, and `guaranteedPortions()` and `stepGuaranteedPortions()` count and step by whole portions.
  - **Renderer**: once scaled, a range shows the whole portions of its upper bound (`8-9.33` reads "8-9 portions"), and the word agrees with the upper bound ("1-2 portions").
  - **Language server**: `gram/sessionChoices` reads `portions` as the compiler does: a range gives its low bound with `portionsRange: true`, and a value such as `4 servings` gives no portions.
  - **Playground and VS Code**: the Portions field reads "Portions (at least)" on a range and sets the factor from the low bound.
