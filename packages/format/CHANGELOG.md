# @gram-lang/format

## 1.7.2

### Patch Changes

- @gram-lang/parser@1.7.2

## 1.7.1

### Patch Changes

- @gram-lang/parser@1.7.1

## 1.7.0

### Minor Changes

- 5cc4e1b: **Language Server & Format**: Faster editing and French localization in VS Code:
    - Reuses the parsed AST across edits and formatting (`formatGram(source, { ast })`), cutting refresh time roughly in half on long recipes.
    - Localized VS Code extension commands, settings, and messages in French and English.
    - Published `@gram-lang/language-server/protocol` types and `listChanges()` in `@gram-lang/format`.
  
  **Deprecated**
    - `@gram-lang/format`: `summarizeChanges` is removed in 2.0.0. Use `listChanges()` instead.
    - `@gram-lang/format`: `FormatterChanges.lowercasedIds` is removed in 2.0.0 (always `0` since the formatter preserves ingredient case).

### Patch Changes

- Updated dependencies [5cc4e1b]
- Updated dependencies [5cc4e1b]
  - @gram-lang/parser@1.7.0

## 1.6.4

### Patch Changes

- f057d1f: **Licensing**: Clarified licensing across all packages: generated recipe outputs are covered by a GPLv3 output exception (`LICENSE-EXCEPTIONS.md`), and the default stylesheets (`gram.css`, `print.css`, `gantt.css`) are licensed under MIT.
- 165bfe5: **Format**: `gram format` no longer lowercases ingredient names (for example, `@Parmesan{50 g}` stays `@Parmesan{50 g}`), so formatting preserves the names shown in recipes.
- Updated dependencies [f057d1f]
  - @gram-lang/parser@1.6.4

## 1.6.3

### Patch Changes

- Updated dependencies [fd891f4]
  - @gram-lang/parser@1.6.3

## 1.6.2

### Patch Changes

- @gram-lang/parser@1.6.2

## 1.6.1

### Patch Changes

- 3a19124: **Format**: Fixed trailing whitespace on a closing frontmatter fence (`---`) at the end of a file without a trailing newline being left behind on the first format pass.
- @gram-lang/parser@1.6.1

## 1.6.0

### Patch Changes

- 7cca5c2: **Format**: Multiple blank lines after the frontmatter now collapse to a single blank line.
- Updated dependencies [3db4015]
- Updated dependencies [cb37a6c]
- Updated dependencies [ca719ff]
  - @gram-lang/parser@1.6.0

## 1.5.2

### Patch Changes

- 4115529: **Format**: Fixed four edge cases where `gram format` could slightly alter a recipe (section headers containing `<`, non-breaking spaces around `<`, `---` blocks inside steps, and trailing zeros in duration fractions).
- Updated dependencies [daddb56]
  - @gram-lang/parser@1.5.2

## 1.5.1

### Patch Changes

- **Format**: `gram format` and format-on-save now rewrite only valid elements and preserve author text and line structure:
  - Plain text in section titles, preparations, comments, and unparsed files stays as written (unparseable files are only repaired and trimmed).
  - Free-text units (`@e{%1.0}`), text temperatures or durations (`^{160 °C/320 °F}`), blank lines inside `/* … */`, and tabs or trailing blanks inside names and titles are kept untouched.
  - Formatting no longer joins text across line breaks (such as `@flour` followed by `{200 g}` on the next line or unclosed `{`) and handles many unclosed braces in linear time.
  - Tab-spaced composite separators (`@yolks{3} < @eggs{3}`) now format cleanly in a single pass.
- **Parser & Format**: The parser and `gram format` now share the same rules for whitespace and line breaks:
  - Lines containing only spaces or tabs end a step just like empty lines, and trailing spaces or tabs on step lines are ignored.
  - Lone `\r` line breaks are recognized, a leading UTF-8 BOM is skipped by the parser and kept by the formatter, and non-ASCII spaces (such as non-breaking spaces) stay plain text.
  - `gram format` writes line breaks as LF without stripping non-ASCII whitespace.
- Updated dependencies
- Updated dependencies
  - @gram-lang/parser@1.5.1

## 1.5.0

### Minor Changes

- a17ebc8: **Language Server, VS Code & Format**: Editors and the formatter now support sums of quantities (`@flour{1 cup + 1 tbsp}`):
  - Quick fixes convert adjacent quantities into a sum (`{1 cup 5 tbsp}` → `{1 cup + 5 tbsp}`), apply suggested percentage resolutions (`{100 g + 10%}` → `{110 g}`), and clarify `oz` after a volume as `fl oz`.
  - Hover previews show the combined total (`= 17 tbsp`) or distinct unit kinds, along with estimated weight from the ingredient database.
  - Unit completion works inside each term of a sum once its number is typed (`{1 cup + 2`).
  - `gram format` spaces `+` and `-` in ingredient sums (leaving ranges, timers, and temperatures untouched) and trims trailing zeros across quantities (`{1.50 kg}` → `{1.5 kg}`, `~{1.50 h}` → `~{1.5 h}`), reporting operator spacing fixes in `quantityOperatorSpacing`.
- e0f8fbf: **Parser & Kitchen**: Decimal numbers can now be written with a comma as well as a point (`{1,5 kg}` and `{1.5 kg}`):
  - Supported in all braced numbers (ingredients, ranges, relative quantities, cookware, temperatures, timers, and section anchors) and displayed in the reader's locale.
  - Commas followed by exactly three digits (`{1,000 g}`) are still read as decimals (`1 g`), with a new `AMBIGUOUS_NUMBER` warning in case a thousand was intended (while `{1.000 kg}` remains `1 kg` without warning).
  - `gram format` trims trailing zeros after a comma (`{1,50}` → `{1,5}`) while keeping `{1,000}` as written.
- f91ec4e: **Parser & Kitchen**: Steps can now mark inline target states with an optional glued verification note (`Whisk until ={ribbon stage}(the batter falls back in a continuous ribbon).`):
  - Only the state sits inside `={…}`, with an optional single-line note attached to `}`; unclosed or empty `={` raises a syntax error, and braceless `@ingredient` names end before a target state (`@salt until ={taste}`).
  - Compiled steps emit a `checkpoint` token (`state`, plus optional `note`) without affecting scaling, scheduling, or the shopping list.
  - Rendered across HTML, Markdown, plain text, and print views; `gram cook` shows checkpoints below each step and reminds you when a step timer rings.
  - `gram diff` tracks added, removed, and changed target states, `gram import` preserves them from sources, and editors highlight them.

## 1.4.2

### Patch Changes

- 268c8ea: **Format**: Fixed a temperature written with a space and trailing zeros, such as `^{160.0 °C}`, that took two runs of the formatter to become `^{160°C}`: it is now fixed in one.

## 1.4.1

No changes in this release.

## 1.4.0

No changes in this release.

## 1.3.0

No changes in this release.

## 1.2.1

## 1.2.0

## 1.1.0

## 1.0.1

## 1.0.0

### Major Changes

- Gram v1.0.0 Official Launch! 🎉

  This milestone release marks the official 1.0.0 launch of Gram:

  - **Brand-New Website & Documentation**: Rebuilt using Astro and Starlight with refined guides and an integrated blog.
  - **Refreshed Visual Identity**: Brand-new logo.
  - **Infrastructure & Stability**: Monorepo stability, test coverage, and migration to self-hosted Forgejo (`git.gram-lang.org`) mirrored to GitHub and Codeberg.

## 1.0.0-beta.5

### Minor Changes

- cf39429: Introduce `@gram-lang/format`, a standalone canonical code formatting engine for `.gram` files with 13 deterministic rules, used by the CLI and Language Server.
- 99aa179: Fixed two bugs in the recipe formatter:

  - A `#cookware` reference at the very start of a line (e.g. `#pan(20cm)`) was incorrectly treated as a malformed section header and got a space inserted after the `#`, turning it into plain text and silently breaking the recipe.
  - Blank-line spacing before a `## Section` header was being promoted to two blank lines instead of Gram's actual convention of exactly one blank line between every step and/or section. The formatter now consistently enforces a single blank line everywhere, including before section headers. As a result, the `sectionSpacing` counter (previously reported alongside `consecutiveBlankLines`) has been removed — this kind of spacing fix is now reported as part of `consecutiveBlankLines`.
