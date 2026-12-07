---
"@gram-lang/format": minor
---

**Deprecated**
  - Format: the `lowercasedIds` count of `FormatterChanges`, removed in 2.0.0. It is always `0` since the formatter keeps an ingredient's case as written; stop reading it (`listChanges` never reports it).
