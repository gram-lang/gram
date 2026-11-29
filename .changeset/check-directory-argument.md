---
"@gram-lang/cli": patch
---

**CLI**: `gram check .` and the other commands that take a file or a glob (`format`, `build`, `shop`, `db sync`, `suggest --pattern`) now accept a folder and check every `.gram` file inside it, instead of failing with `EISDIR`.
