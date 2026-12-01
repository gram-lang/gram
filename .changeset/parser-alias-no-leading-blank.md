---
"@gram-lang/parser": minor
"@gram-lang/kitchen": minor
"@gram-lang/modules": minor
---

**Parser & Kitchen**: Component aliases must now immediately follow `:` (`@dry white wine:wine{10ml}`); `: ` is now ordinary punctuation instead of swallowing text, and spaced aliases raise `ALIAS_AFTER_BLANK` (auto-fixable with `--fix`).
