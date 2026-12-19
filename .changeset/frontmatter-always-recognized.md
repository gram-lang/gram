---
"@gram-lang/parser": minor
"@gram-lang/kitchen": minor
"@gram-lang/modules": minor
---

**Frontmatter**: a `---` block is always read as the frontmatter, so a line Gram cannot read no longer loses the whole block:
  - blank lines and `//` comments may come before the block; such a comment stays in the recipe, before the first step;
  - a dotted key, an indented line, a `# …` line or any other line that is not `key: value` is left out, and the other keys are still read;
  - a value holding a mapping or a nested list (`[{ flavour: sweet }]`) is kept as written instead of being cut at its commas;
  - a new `UNREAD_FRONTMATTER_LINE` warning shows on each part left out, with `data: { kind }` (in an imported module, on its `@use` line); the AST lists them in `unreadFrontmatter`;
  - the lint code `UNREAD_FRONTMATTER` is removed: it could no longer fire, and `UNREAD_FRONTMATTER_LINE` keeps its fix that removes a `# …` line.
