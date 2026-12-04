---
"@gram-lang/modules": patch
---

**Language Server**: The quick fix of `MISSING_TITLE` now adds the `title:` line to a frontmatter that follows a byte order mark, and is no longer offered when the first line only starts with `---` without opening a frontmatter.
