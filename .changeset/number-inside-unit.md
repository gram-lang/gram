---
"@gram-lang/kitchen": minor
---

**Kitchen**: a number inside an ingredient's unit is no longer read in silence: `@sugar{2 to 3 tbsp}` or `@sucre{2 à 3 c. à soupe}` now raises `INVALID_UNIT` with the reason `numberInUnit`, as `{2 à 3}` already did, since the `3` is never scaled or counted (#472). A packet size such as `{1 tin of 400 g}` raises it too, since nothing in its shape sets it apart from a range; neither gets a `data.suggestion`, and the quantity stays as written.
