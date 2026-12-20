---
"@gram-lang/kitchen": minor
---

**Kitchen**: a display name holding a colon after a blank (`@salt: fine: grey{2 g}`) no longer loses its quantity in silence: it now raises `ALIAS_AFTER_BLANK` like `@salt: fine{2 g}` (#466). Since a display name stops at the next colon, no glued form keeps the quantity, so `data.suggestion` is left out and no quick fix is offered.
