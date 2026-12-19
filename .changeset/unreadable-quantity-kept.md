---
"@gram-lang/parser": minor
"@gram-lang/kitchen": minor
"@gram-lang/modules": minor
---

**Quantities**: braces Gram cannot read as a quantity no longer fail the whole file:
  - on an ingredient or a reference (`@yeast{1 sachet de 7,5 g}`), the text is kept as written, never scaled, and shown in the shopping list; a composite parent reads with no quantity, a tool with no count;
  - an `INVALID_QUANTITY` warning shows on the braces, with four new reasons: `notAQuantity`, `gluedRatio` and `cookwareTemperature` (both with a `data.suggestion` the language server applies), and `cookwareCount`;
  - the AST keeps the braces as a `TextQuantity` on an ingredient or a reference, and in `unreadQuantity` on a composite parent or a tool; the preparation and the parent written after them are read as usual;
  - an unclosed brace is still a parse error.
