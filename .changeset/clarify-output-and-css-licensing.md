---
"@gram-lang/analyzer": patch
"@gram-lang/cli": patch
"@gram-lang/format": patch
"@gram-lang/i18n": patch
"@gram-lang/kitchen": patch
"@gram-lang/language-server": patch
"@gram-lang/modules": patch
"@gram-lang/parser": patch
"@gram-lang/renderer": patch
"@gram-lang/scheduler": patch
"gram-lang": patch
---

**Renderer & Packaging**: Clarified output and stylesheet licensing across all published packages:
  - Added a GPLv3 Section 7 output exception (`LICENSE-EXCEPTIONS.md`) so JSON, HTML, print HTML, Markdown, plain text, and run sheet outputs generated from `.gram` recipes are not covered by the GPL.
  - Licensed default browser stylesheets (`gram.css`, `print.css`, `gantt.css`) under the MIT License (`LICENSE-MIT`) with a bundler-preserved `/*! SPDX-License-Identifier: MIT ... */` header.
  - Included `LICENSE` and `LICENSE-EXCEPTIONS.md` in every published package tarball and unified license metadata on `GPL-3.0-or-later`.
