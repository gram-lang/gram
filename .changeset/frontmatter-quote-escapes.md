---
"@gram-lang/parser": patch
---

**Parser**: Frontmatter quotes now read as in YAML, so an apostrophe inside a quoted value no longer shows doubled:
  - inside single quotes, `''` is an apostrophe (`'baker''s percentages'` reads `baker's percentages`);
  - inside double quotes, `\"` is a quote and `\\` a backslash;
  - an inline list splits only on the commas outside quotes (`tags: ['salt, pepper', 'bread']` has two items).
