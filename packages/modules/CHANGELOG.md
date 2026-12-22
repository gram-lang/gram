# @gram-lang/modules

## 1.7.2

### Patch Changes

- Updated dependencies [67ef721]
- Updated dependencies [55d7654]
  - @gram-lang/analyzer@1.7.2
  - @gram-lang/kitchen@1.7.2
  - @gram-lang/parser@1.7.2

## 1.7.1

### Patch Changes

- 842d2c1: **Modules, I18n & Kitchen**: Words matching JavaScript object properties (`toString`, `constructor`, `__proto__`) are no longer mistaken for declared aliases, units, languages, or intermediates.
- Updated dependencies [b7bb120]
- Updated dependencies [efa6903]
- Updated dependencies [842d2c1]
- Updated dependencies [a4a96c0]
  - @gram-lang/kitchen@1.7.1
  - @gram-lang/analyzer@1.7.1
  - @gram-lang/parser@1.7.1

## 1.7.0

### Minor Changes

- 5cc4e1b: **Parser, Kitchen, Renderer & CLI**: Display, convert, and edit temperatures in `°C` or `°F`, including below zero:
    - Added the `temperatureUnit` setting (`source`, `celsius`, `fahrenheit`) across all views, `.gram/config.yaml`, and `--temperature-unit` on `gram view`, `export`, `print`, `plan`, and `cook`, with source tooltips and en-dash ranges (`350–375 °F`).
    - Added below-zero temperature parsing (`^{-18°C}`, `^{-20 - -18°C}`), canonical `celsius` / `celsiusRange` fields on compiled temperatures, and Celsius comparison in `diffRecipes`.
    - Added editor hover conversion, `°C`/`°F` completion, quick-fix refactors (convert one or all temperatures), and `gram.temperatureUnit` inlay hints.
- 5cc4e1b: **Modules, CLI & Language Server**: Separated recipe language from interface language on a single shared pipeline:
    - A recipe's `language:` frontmatter now always governs how its units and quantities are read, while the CLI and editor keep the reader's interface language for labels, views, and diagnostic links (`docUrlOf()`).
    - Added `compileComposedGraph()`, `resolveRecipeLanguage()`, and `findProjectRoot()` / `searchProjectRoot()` (`@gram-lang/modules/node`).
- 5cc4e1b: **Kitchen, Analyzer & Modules**: Stabilized compiled and analyzed JSON contracts with official JSON Schemas (`conformance/schema/`), without changing the JSON output:
    - Added `tokenKind(token, section)` and `isUsage(token)` to distinguish ingredients from cookware even when both share an id (`@pan{1}` and `#pan`).
    - Added documented `usageId` on mentions and `usageIds` on shopping entries, with `mentionCopies()` and `alignCopies()` to keep step copies in sync.
    - Tightened TypeScript types to match the JSON output (`Usage` is now a union, omitted fields are optional, and analysis fields move to `@gram-lang/analyzer` types such as `AnalyzedUsage` and `AnalyzedShoppingEntry`).
  
  **Deprecated**
    - `@gram-lang/kitchen`: Telling an ingredient mention from a cookware mention by its missing `type` or via `registry.cookware` (`json-mention-without-type`) is removed in 2.0.0. Use `tokenKind(token, section)`; from 2.0.0 every mention carries `type: "ingredient"` or `"cookware"`.
    - `@gram-lang/kitchen`: `_usageId` on a mention and `_usageIds` on a shopping entry (`json-internal-usage-ids`) are removed in 2.0.0. Read `usageId` and `usageIds` instead.
    - `@gram-lang/kitchen`: Analysis fields (`normalizedMass`, `conversionMethod`, `isEstimate`, `purchasingMass`, `bakersPercentage`) on `Usage`, `ShoppingListItem`, and `CompositeItem` are removed in 2.0.0. Read them on `@gram-lang/analyzer` types (`AnalyzedUsage`, `AnalyzedShoppingListItem`, `AnalyzedCompositeItem`, `AnalyzedShoppingEntry`).
    - `@gram-lang/renderer` & `@gram-lang/analyzer`: Reading an alternative group typed `"group"` is removed in 2.0.0. Type alternative groups `"alternative"`.

### Patch Changes

- Updated dependencies [5cc4e1b]
- Updated dependencies [5cc4e1b]
- Updated dependencies [5cc4e1b]
- Updated dependencies [5cc4e1b]
- Updated dependencies [5cc4e1b]
- Updated dependencies [5cc4e1b]
- Updated dependencies [5cc4e1b]
  - @gram-lang/parser@1.7.0
  - @gram-lang/kitchen@1.7.0
  - @gram-lang/analyzer@1.7.0

## 1.6.4

### Patch Changes

- f057d1f: **Licensing**: Clarified licensing across all packages: generated recipe outputs are covered by a GPLv3 output exception (`LICENSE-EXCEPTIONS.md`), and the default stylesheets (`gram.css`, `print.css`, `gantt.css`) are licensed under MIT.
- Updated dependencies [f057d1f]
- Updated dependencies [0f87f7d]
- Updated dependencies
- Updated dependencies [16e98ef]
  - @gram-lang/analyzer@1.6.4
  - @gram-lang/kitchen@1.6.4
  - @gram-lang/parser@1.6.4

## 1.6.3

### Patch Changes

- d4bcd03: **Language Server**: The quick fix of `MISSING_TITLE` now adds the `title:` line to a frontmatter that follows a byte order mark, and is no longer offered when the first line only starts with `---` without opening a frontmatter.
- 85ee6c6: **Modules**: An `@use` refused before it is resolved (an absolute path, a backslash, an `https://` address) no longer turns every use of its binding into an "undefined reference" error: the binding is kept, as for a module that cannot be found, and the import itself carries the only diagnostics.
- Updated dependencies [7ae8c3a]
- Updated dependencies [fd891f4]
- Updated dependencies [0c08f03]
- Updated dependencies [6e9ba95]
- Updated dependencies [fd10a52]
  - @gram-lang/kitchen@1.6.3
  - @gram-lang/parser@1.6.3
  - @gram-lang/analyzer@1.6.3

## 1.6.2

### Patch Changes

- Updated dependencies [abfc49e]
  - @gram-lang/analyzer@1.6.2
  - @gram-lang/kitchen@1.6.2
  - @gram-lang/parser@1.6.2

## 1.6.1

### Patch Changes

- @gram-lang/analyzer@1.6.1
  - @gram-lang/kitchen@1.6.1
  - @gram-lang/parser@1.6.1

## 1.6.0

### Minor Changes

- 34d4f85: **CLI**: `gram check` now matches editor diagnostics and adds automation options:
    - `--fix` applies safe fixes in place (`~{15%min}` → `~{15 min}`, spaced composites, deprecated frontmatter keys, missing blank lines).
    - `--format json` outputs a versioned JSON report for CI and AI agents.
    - `--strict` now also flags ingredients missing from the database (use `--skip-db` to opt out).
- e893bae: **Kitchen & Renderer**: Unified frontmatter key registry (`FRONTMATTER_KEYS`, including `language`), cleaner `lastUpdated` display in HTML recipes, and new `DEPRECATED_FRONTMATTER_KEY` warning.
  
  **Deprecated**
    - `@gram-lang/kitchen` & `@gram-lang/renderer`: Frontmatter keys `servings`, `yield`, and `yields` will be removed in 2.0.0. Use `portions` instead of `servings`, and `makes` instead of `yield` or `yields`.
- 34d4f85: **Language Server**: Configurable linting and new writing checks:
    - Tune rules in `.gram/config.yaml` (`lint.rules`) or silence per step with `// gram-ignore CODE`.
    - Adds `LOST_INGREDIENT`, `MERGED_STEP_LINE`, `SUSPECT_INGREDIENT_NAME`, and `UNREAD_FRONTMATTER`, plus a quick fix to add unknown ingredients to `ingredients.yaml`.
    - Exposes the shared lint layer via the experimental `@gram-lang/modules/lint` entry point.
- 34d4f85: **Language Server**: New editing aids across all LSP editors — frontmatter completion and hover, completion for existing cookware/timers/tracks (`#`, `^`, `~`, `~_`), `Ctrl+Click` and export completion on `@use`, and symbol occurrence highlighting.
- cb37a6c: **Parser & Kitchen**: Component aliases must now immediately follow `:` (`@dry white wine:wine{10ml}`); `: ` is now ordinary punctuation instead of swallowing text, and spaced aliases raise `ALIAS_AFTER_BLANK` (auto-fixable with `--fix`).

### Patch Changes

- da8238d: **Modules, CLI & Language Server**: Hardened `@use` paths across platforms — rejects backslashes (`MODULE_SPECIFIER_INVALID`) and null bytes, allows folders starting with `..` (e.g. `..notes/`), and confines editor `@use` completion to the project.
- Updated dependencies [6dbf0f2]
- Updated dependencies [34d4f85]
- Updated dependencies [ace9da9]
- Updated dependencies [e893bae]
- Updated dependencies [3db4015]
- Updated dependencies [34d4f85]
- Updated dependencies [cb37a6c]
- Updated dependencies [ca719ff]
- Updated dependencies [543bb23]
  - @gram-lang/analyzer@1.6.0
  - @gram-lang/kitchen@1.6.0
  - @gram-lang/parser@1.6.0

## 1.5.2

### Patch Changes

- Updated dependencies [9a09465]
- Updated dependencies [ccdbca7]
- Updated dependencies [daddb56]
- Updated dependencies [14f9a9f]
  - @gram-lang/kitchen@1.5.2
  - @gram-lang/analyzer@1.5.2
  - @gram-lang/parser@1.5.2

## 1.5.1

### Patch Changes

- Updated dependencies [d3b2c04]
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies [6abae89]
- Updated dependencies [3080adf]
  - @gram-lang/kitchen@1.5.1
  - @gram-lang/parser@1.5.1
  - @gram-lang/analyzer@1.5.1

## 1.5.0

### Minor Changes

- 073d4f1: **Parser & Kitchen**: An ingredient or intermediate quantity can now be written as a sum or difference of terms (`@flour{1 cup + 1 tbsp}`, `@sugar{1 cup - 2 tbsp}`, `@butter{1 cup + 20 g}`, `&dough{1 kg + 200 g}`):
  - Supports any number of `+`/`-` terms (including fractions and ranges) on ingredients, composite parents (`<@oranges{1 lb + 4 oz}`), and intermediates (including `@use` base yields); scaling multiplies each term, and `gram import` now preserves multi-measure sums instead of folding them into decimals.
  - Steps and section ingredient lists keep sums as written (`100 g + 100 g`), while scaled amounts format cleanly for cooking (`2 cup + 2 tbsp`, `2.4 kg`); compiled JSON stores terms in `parts` (with `minus: true` for subtraction) and totals in `qty`/`unit` (or full text in `unit` for mixed unit kinds).
  - Invalid sums (missing unit, percentage, multiplication, subtracting a range or across unit kinds, zero total) raise `INVALID_QUANTITY` with a suggestion in `data`; `OZ_AFTER_VOLUME` flags `oz` after a volume (`{1 cup + 2 oz}`), and `INVALID_UNIT` suggests a sum for adjacent quantities (`{1 kg 200 g}`).
  - Masses and nutrition weigh each term individually (returning no mass if any term cannot be weighed), `gram diff` shows formatted quantities via `fromText`/`toText`, `@gram-lang/renderer` exports `formatUsageQuantity`, and `@gram-lang/i18n` exports `termsTotal`, `mergeTerms`, `formatTerms`, and `Term`.
- 8d1b62e: **Parser & Kitchen**: Timers and section anchors now support natural duration syntax in English and French, with or without spaces:
  - Accepts compound durations (`~{1h30}`, `~{1 hr 30 mins}`, `~{1 heure 30}`, `~{1h + 30min}`, `~{2min30}`), clock notation (`~{1:30 h}`, `~{0:04:30}`), primes (`~{5'30"}`, `~{10'}`), ranges (`~{1h30-2h}`, `~{45 min - 1 h}`), section anchors (`~{-1h30}`, `~{-1j 12h}`), and aliases like `hr`, `hrs`, and `mn`. `gram import` now outputs these natural forms and avoids ambiguous notations like `~{1:30}`.
  - Ambiguous or invalid durations (`~{1:30}`, `~{1h75}`, reversed ranges) raise `INVALID_DURATION` with a suggested fix and are excluded from total time; anchor warnings now point directly to the anchor.
  - Compiled timers store the source text in `raw` and total minutes in `minutes` (normalizing `quantity`/`unit` to the smallest written unit for new forms) and are scheduled like any other timer.
  - Exposes `parseDuration` (`@gram-lang/i18n`) and `readAnchor` (`@gram-lang/kitchen`), and adds `loc` to AST section anchors.
- d5fe9c3: **Parser, Kitchen & Analyzer**: Ingredients, intermediates, and timers can now be written as unit ratios:
  - Supports ratios across units or counts on ingredients (`@eggs{1 / 100 g @&flour}`, `@salt{15 g / 1 L @&water}`), homemade preparations (`&stock{250 ml / 100 g @&rice}`, plus percentages like `&stock{250% @&rice}`), and proportional timers (`~{15 min / 500 g @&roast}`, `~{4 min / @&cutlet}`).
  - Resolves compatible units at compile time and cross-family ratios via the ingredient database; incompatible or zero-denominator ratios raise `RELATIVE_QUANTITY_UNKNOWN_MASS` (with `reason`) or `INVALID_QUANTITY` (`reason: "zeroRatioDenominator"`) instead of guessing.
  - Whole-use references to a section preparation (`Roll out the &dough`) now estimate mass from the producing section, while step-produced intermediates (`Mix … ->&dough`) require an explicit amount (`reason: "stepProducer"`); warnings and formulas in imported bases display original author names rather than internal aliases.
  - Scaling a recipe re-resolves all ratios and recomputes the schedule, total times, and shopping list.
  - Views display resolved ratios in tooltips, and the language server provides syntax highlighting, target completion, intermediate renaming, hover previews, and inlay hints.

### Patch Changes

- Updated dependencies [aa78c53]
- Updated dependencies [073d4f1]
- Updated dependencies [e0f8fbf]
- Updated dependencies [8d1b62e]
- Updated dependencies [7d15360]
- Updated dependencies [f4c6943]
- Updated dependencies [a9e6231]
- Updated dependencies [92bec33]
- Updated dependencies [f91ec4e]
- Updated dependencies [238e012]
- Updated dependencies [4d4b12e]
- Updated dependencies [55188fc]
- Updated dependencies [d5fe9c3]
- Updated dependencies [4d5f79f]
  - @gram-lang/analyzer@1.5.0
  - @gram-lang/parser@1.5.0
  - @gram-lang/kitchen@1.5.0

## 1.4.2

### Patch Changes

- Updated dependencies [6620c24]
- Updated dependencies [3ecc785]
  - @gram-lang/parser@1.4.2
  - @gram-lang/kitchen@1.4.2
  - @gram-lang/analyzer@1.4.2

## 1.4.1

### Patch Changes

- Updated dependencies [d946b46]
- Updated dependencies [4608f96]
- Updated dependencies [efbb381]
  - @gram-lang/analyzer@1.4.1
  - @gram-lang/parser@1.4.1
  - @gram-lang/kitchen@1.4.1

## 1.4.0

### Patch Changes

- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - @gram-lang/kitchen@1.4.0
  - @gram-lang/analyzer@1.4.0
  - @gram-lang/i18n@1.4.0
  - @gram-lang/parser@1.4.0

## 1.3.0

### Patch Changes

- a5891a9: **Modules**: Fixed a misleading error message: a syntax error in the recipe you are editing was reported as coming from an "imported module", even when the recipe imports nothing. It now shows the plain syntax error, and the "imported module" wording is kept only for errors that really are in an imported file.
- 95698cc: **Modules & Rendering**: Intermediates declared inside imported modules now show the name you wrote (for example `pressed`) instead of an internal path like `tofu$marinated$pressed`, in `gram view`, HTML and Markdown output.
- Updated dependencies [48c856d]
- Updated dependencies [95698cc]
- Updated dependencies [fac320b]
  - @gram-lang/analyzer@1.3.0
  - @gram-lang/parser@1.3.0
  - @gram-lang/kitchen@1.3.0
  - @gram-lang/i18n@1.3.0

## 1.2.1

### Patch Changes

- Updated dependencies [c8c4d49]
  - @gram-lang/i18n@1.2.1
  - @gram-lang/analyzer@1.2.1
  - @gram-lang/kitchen@1.2.1
  - @gram-lang/parser@1.2.1

## 1.2.0

### Minor Changes

- 2bab3cd: **Parser & Kitchen**: Introduced modular recipes and multi-file imports via the `@use` directive:
  - Import external base recipes directly into a recipe using `@use "./bases/shortcrust-pastry.gram" as &shortcrust`.
  - Imported steps seamlessly interleave into the global ALAP scheduling timeline, preserving resting times and dependencies.
  - Automatically scales imported base quantities when referenced with specific yields (e.g. `&shortcrust{250g}` halves a 500 g base recipe).
  - Supports destructured multi-yield imports (e.g. `@use "./bases/tart-elements.gram" as { &crust, &frangipane }`) scaling each component independently.
  - Supports multi-word bindings using bracket notation (e.g. `@use "..." as &pastry dough{}`).
  - Resolves project-root paths (`@/bases/...`) and custom path aliases defined under `paths:` in `.gram/config.yaml`.
  - Added `--stock` CLI flag to treat pre-made base imports as stock items (zero timeline overhead, single shopping list line, retaining full nutritional totals).
  - Supports retro-planning timeline offsets directly on `@use` import lines (e.g. `@use "./bases/levain-starter.gram" as &starter ~{-2d}`).
  - Spliced sections in HTML, Markdown, and print outputs display origin badges crediting their source module.
  - `gram diff` and `gram watch` now track import additions, removals, rebinding, rescaling, and dependency file changes.
  - Language Server and VS Code extension support live dependency composition, Go to Definition into base files, path auto-completion, and quick-fix diagnostics for missing exports.
  - Exported `createMemoryHost` from `@gram-lang/modules` for browser and in-memory module graph resolution.
  - Corrected whole-recipe mass and nutrition totals to accurately include spliced intermediate (`-> &`) masses.
  - Normalized rescaled ingredient quantities to one decimal place for display consistency across all outputs.

### Patch Changes

- f617b4c: **Parser & Kitchen**: Improved clarity and tone for diagnostic messages and revised severity tiers:
  - Reworded compiler and module diagnostic messages to provide actionable guidance and avoid alarmist phrasing for standard culinary approximations.
  - Reclassified non-critical notices (`MISSING_MACROS`, `UNKNOWN_MASS`, `TRACK_CONTENTION`) to `info` severity so they do not clutter warning counters.
  - Enhanced Playground and editor diagnostic styling with dedicated color schemes for errors (red), warnings (amber), and notices (blue).
- Updated dependencies [9331a4b]
- Updated dependencies [c31a583]
- Updated dependencies [f617b4c]
- Updated dependencies [2bab3cd]
- Updated dependencies [8a4056b]
- Updated dependencies [aaf8cee]
  - @gram-lang/kitchen@1.2.0
  - @gram-lang/i18n@1.2.0
  - @gram-lang/parser@1.2.0
  - @gram-lang/analyzer@1.2.0
