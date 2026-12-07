---
"@gram-lang/kitchen": patch
"@gram-lang/renderer": patch
---

**Kitchen & Renderer**: an ingredient is marked optional in a list only when every mention of it is optional:
  - The shopping list no longer marks an entry optional when one of its mentions is required (`@?sugar{10 g}` then `@sugar{20 g}` needs 30 g).
  - A section's ingredient list now keeps the optional mark: `aggregateSectionIngredients` returns the mentions' `modifiers`, and the HTML, Markdown and text views write "(optional)".
  - The HTML shopping list writes "(optional)" too, like the Markdown one.
