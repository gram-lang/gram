---
"@gram-lang/kitchen": patch
---

**Kitchen**: an `INVALID_UNIT` warning for a unit that reads as two quantities no longer suggests a sum that does not parse. For `{1 cup 5' tbsp}`, the editor quick fix used to write `{1 cup + 5' tbsp}`, a syntax error; the warning now stays, without a suggestion.
