# @gram-lang/kitchen

## 1.7.2

### Patch Changes

- 55d7654: A recipe served as a range (`portions: 4-6`) keeps its range:
    - **Kitchen**: scaling multiplies both bounds (`4-6` scaled by 2 gives `8-12`) instead of keeping only the low bound (`8`).
    - **Analyzer**: the nutrition estimate leaves out the per-portion figures on a range instead of dividing by its low bound in silence; an explicit `portions` option still picks a count.
- Updated dependencies [d3d18d9]
- Updated dependencies [58900f6]
  - @gram-lang/i18n@1.7.2
  - @gram-lang/scheduler@1.7.2
  - @gram-lang/parser@1.7.2

## 1.7.1

### Patch Changes

- b7bb120: **Kitchen**: Trailing punctuation on a braced name (`@red berries.{}`, `#large pan.{}`, `&dough.{}`) is no longer dropped from step text, while keeping the name clean in ingredient and cookware lists.
- efa6903: **Kitchen**: Recipe-level `cookware` now lists each item once instead of repeating it for every step, keeping the highest count (`#bowl{2}` and `#bowl{3}` -> 3) and marking it optional only if every mention is.
- 842d2c1: **Modules, I18n & Kitchen**: Words matching JavaScript object properties (`toString`, `constructor`, `__proto__`) are no longer mistaken for declared aliases, units, languages, or intermediates.
- Updated dependencies [842d2c1]
  - @gram-lang/i18n@1.7.1
  - @gram-lang/parser@1.7.1
  - @gram-lang/scheduler@1.7.1

## 1.7.0

### Minor Changes

- 5cc4e1b: **Parser, Kitchen, Renderer & CLI**: Display, convert, and edit temperatures in `°C` or `°F`, including below zero:
    - Added the `temperatureUnit` setting (`source`, `celsius`, `fahrenheit`) across all views, `.gram/config.yaml`, and `--temperature-unit` on `gram view`, `export`, `print`, `plan`, and `cook`, with source tooltips and en-dash ranges (`350–375 °F`).
    - Added below-zero temperature parsing (`^{-18°C}`, `^{-20 - -18°C}`), canonical `celsius` / `celsiusRange` fields on compiled temperatures, and Celsius comparison in `diffRecipes`.
    - Added editor hover conversion, `°C`/`°F` completion, quick-fix refactors (convert one or all temperatures), and `gram.temperatureUnit` inlay hints.
- 5cc4e1b: **Kitchen, Analyzer & Modules**: Stabilized compiled and analyzed JSON contracts with official JSON Schemas (`conformance/schema/`), without changing the JSON output:
    - Added `tokenKind(token, section)` and `isUsage(token)` to distinguish ingredients from cookware even when both share an id (`@pan{1}` and `#pan`).
    - Added documented `usageId` on mentions and `usageIds` on shopping entries, with `mentionCopies()` and `alignCopies()` to keep step copies in sync.
    - Tightened TypeScript types to match the JSON output (`Usage` is now a union, omitted fields are optional, and analysis fields move to `@gram-lang/analyzer` types such as `AnalyzedUsage` and `AnalyzedShoppingEntry`).
  
  **Deprecated**
    - `@gram-lang/kitchen`: Telling an ingredient mention from a cookware mention by its missing `type` or via `registry.cookware` (`json-mention-without-type`) is removed in 2.0.0. Use `tokenKind(token, section)`; from 2.0.0 every mention carries `type: "ingredient"` or `"cookware"`.
    - `@gram-lang/kitchen`: `_usageId` on a mention and `_usageIds` on a shopping entry (`json-internal-usage-ids`) are removed in 2.0.0. Read `usageId` and `usageIds` instead.
    - `@gram-lang/kitchen`: Analysis fields (`normalizedMass`, `conversionMethod`, `isEstimate`, `purchasingMass`, `bakersPercentage`) on `Usage`, `ShoppingListItem`, and `CompositeItem` are removed in 2.0.0. Read them on `@gram-lang/analyzer` types (`AnalyzedUsage`, `AnalyzedShoppingListItem`, `AnalyzedCompositeItem`, `AnalyzedShoppingEntry`).
    - `@gram-lang/renderer` & `@gram-lang/analyzer`: Reading an alternative group typed `"group"` is removed in 2.0.0. Type alternative groups `"alternative"`.
- 5cc4e1b: **Kitchen & Renderer**: Multi-term shopping list entries now keep the author's original terms in `parts` alongside the total (`formatUsageQuantity()` formats them as written; `{ buying: true }` and `termsToBuy()` use the total).
- 5cc4e1b: **Parser, Kitchen, Analyzer & i18n**: Dropped `zod` from the core runtime (`@gram-lang/parser`, `@gram-lang/kitchen`, and `analyze()` now throw `InvalidFactorError` or `TypeError` on invalid options) and added lighter subpaths (`@gram-lang/analyzer/schemas`, `@gram-lang/analyzer/nutrients`, `@gram-lang/i18n/units`, `@gram-lang/i18n/locales`).
  
  **Deprecated**
    - `@gram-lang/scheduler`: `scheduleALAP` is removed in 2.0.0. Call `layout()` instead.
    - `@gram-lang/i18n`: `getAiLanguageInstruction` is removed in 2.0.0. Build the language instruction in your own prompt code.

### Patch Changes

- 5cc4e1b: **Kitchen, Renderer & CLI**: An ingredient and a piece of cookware sharing a name (`@pan{1}` next to `#pan`) are no longer confused in overlap warnings, recipe/run-sheet styling, or `gram cook` (which also stops listing declarations like `->&sauce` as ingredients).
- 5cc4e1b: **Kitchen**: A cookware alternative group with an amount (`#pot{2}|#wok`) now scales in the section's cookware list as it does in the step when scaling afterwards (`applyScale` and the scale slider).
- Updated dependencies [5cc4e1b]
- Updated dependencies [5cc4e1b]
  - @gram-lang/parser@1.7.0
  - @gram-lang/i18n@1.7.0
  - @gram-lang/scheduler@1.7.0

## 1.6.4

### Patch Changes

- f057d1f: **Licensing**: Clarified licensing across all packages: generated recipe outputs are covered by a GPLv3 output exception (`LICENSE-EXCEPTIONS.md`), and the default stylesheets (`gram.css`, `print.css`, `gantt.css`) are licensed under MIT.
- 0f87f7d: **Kitchen**: `INVALID_UNIT` warnings for malformed multi-quantity units no longer offer a quick fix that produces invalid syntax; the warning is kept without a suggestion.
- 16e98ef: **Kitchen & Renderer**: An ingredient is now marked optional in a list only when every mention of it is optional:
    - Shopping lists no longer mark an entry optional when at least one mention is required (for example, `@?sugar{10 g}` followed by `@sugar{20 g}` needs 30 g).
    - Section ingredient lists and the HTML shopping list now preserve and display "(optional)" across HTML, Markdown, and text views (`aggregateSectionIngredients` now returns `modifiers`).
- Updated dependencies [f057d1f]
- Updated dependencies
  - @gram-lang/i18n@1.6.4
  - @gram-lang/parser@1.6.4
  - @gram-lang/scheduler@1.6.4

## 1.6.3

### Patch Changes

- 7ae8c3a: **Kitchen**: The Cooklang separator hint of `INVALID_UNIT` is no longer given when the unit after the `%` does not start like a unit (`@milk{1/2 %' cup}`), so its quick fix no longer turns the quantity into one that does not parse (`{1/2 ' cup}`).
- 0c08f03: **Kitchen**: A range written in words is no longer silently misread, in any language (nothing is guessed, the range must be written with `-`):
    - `@eggs{2 à 3}` (or `{2 to 3}`, `{2 bis zu 3}`) now raises `INVALID_UNIT` with the new reason `numberInUnit` and the suggestion `2-3`: the `3` was left in the unit, never scaled or counted.
    - `~{25 à 30 min}` now raises `INVALID_DURATION` with the suggestion `25-30 min`, which the language server's quick fix writes in, instead of an `INVALID_UNIT` on the word `à`.
- 6e9ba95: **Kitchen**: The `percentTerm` reason of `INVALID_QUANTITY` no longer suggests a total that is not positive (`@milk{0,5%-0,75 l}` suggested `-0.75 l`), so its quick fix no longer turns the quantity into one that does not parse.
- fd10a52: **Kitchen**: A ligature in an element's name (`ﬁ`, `ﬂ`, `ﬀ`, `ﬃ`, `ﬄ`, `ﬅ`, `ﬆ`, `ĳ`), common in text pasted from a PDF, is now spelled out in its id like `œ` and `æ` already were, so `@ﬁne flour` and `@fine flour` are one ingredient in the shopping list and find the same database entry.
- Updated dependencies [fd891f4]
- Updated dependencies [c9eaec5]
- Updated dependencies [c5ecd0b]
  - @gram-lang/parser@1.6.3
  - @gram-lang/i18n@1.6.3
  - @gram-lang/scheduler@1.6.3

## 1.6.2

### Patch Changes

- abfc49e: **Analyzer & Kitchen**: Clarified `NO_BAKERS_REFERENCE` and `INVALID_BAKERS_REFERENCE` warning messages and stopped suggesting the CLI-only `--bakers-reference` flag in the editor and playground.
- @gram-lang/i18n@1.6.2
  - @gram-lang/parser@1.6.2
  - @gram-lang/scheduler@1.6.2

## 1.6.1

### Patch Changes

- @gram-lang/i18n@1.6.1
  - @gram-lang/parser@1.6.1
  - @gram-lang/scheduler@1.6.1

## 1.6.0

### Minor Changes

- ace9da9: **Parser & Kitchen**: Common writing mistakes now raise actionable warnings with editor quick fixes (`REFERENCE_TO_INGREDIENT` for `&flour` on raw ingredients, `%` in `~{15%min}` / `@flour{200%g}`, and `#oven{180°C}` → `^oven{180°C}`).
- e893bae: **Kitchen & Renderer**: Unified frontmatter key registry (`FRONTMATTER_KEYS`, including `language`), cleaner `lastUpdated` display in HTML recipes, and new `DEPRECATED_FRONTMATTER_KEY` warning.
  
  **Deprecated**
    - `@gram-lang/kitchen` & `@gram-lang/renderer`: Frontmatter keys `servings`, `yield`, and `yields` will be removed in 2.0.0. Use `portions` instead of `servings`, and `makes` instead of `yield` or `yields`.
- 34d4f85: **Language Server**: New editing aids across all LSP editors — frontmatter completion and hover, completion for existing cookware/timers/tracks (`#`, `^`, `~`, `~_`), `Ctrl+Click` and export completion on `@use`, and symbol occurrence highlighting.
- cb37a6c: **Parser & Kitchen**: Component aliases must now immediately follow `:` (`@dry white wine:wine{10ml}`); `: ` is now ordinary punctuation instead of swallowing text, and spaced aliases raise `ALIAS_AFTER_BLANK` (auto-fixable with `--fix`).

### Patch Changes

- 543bb23: **Kitchen**: `@&flour` now matches `@Flour{100 g}` case-insensitively instead of raising `UNDEFINED_REFERENCE`.
- Updated dependencies [3db4015]
- Updated dependencies [cb37a6c]
- Updated dependencies [ca719ff]
  - @gram-lang/parser@1.6.0
  - @gram-lang/i18n@1.6.0
  - @gram-lang/scheduler@1.6.0

## 1.5.2

### Patch Changes

- 9a09465: **Kitchen, Analyzer & Renderer**: Composite ingredients used in different units (e.g. `@butter{100 g}` and `@brown butter{1}<@butter{2}`) now stay separate on the shopping list instead of adding up incompatible units, and a parent also used whole (`@eggs{1}` next to `@egg yolks{2}<@eggs{2}`) can now be targeted by `--scale`.
- ccdbca7: **Kitchen & i18n**: Timers with decimal fractions (`~{1.5/2 min}`, `~{1,5/2 h}`) now work instead of raising `INVALID_DURATION`.
- 14f9a9f: **Kitchen & Language Server**: Writing spaces around `<` in a composite (`@lemon zest{1} < @lemon{2}`) now raises a `SPACED_COMPOSITE` warning with a one-click fix in the editor instead of silently counting both ingredients.
- Updated dependencies [ccdbca7]
- Updated dependencies [daddb56]
  - @gram-lang/i18n@1.5.2
  - @gram-lang/parser@1.5.2
  - @gram-lang/scheduler@1.5.2

## 1.5.1

### Patch Changes

- d3b2c04: **Kitchen**: Intermediates and task-graph links now match by canonical ID, ignoring case and accents:
  - `->&Dough` and `&dough{}` (or `->&Pâte{}` and `&pate{}`) now link reliably in the schedule, and circular references across mismatched casing (`&A` / `&B`) are properly detected.
  - Compiled task graphs now store canonical IDs in `produces`, `consumes`, and `intermediate` so formatting no longer alters them.
- **Kitchen**: Marking more than one ingredient as the baker's-percentage base (`@*flour{500 g}` and `@*rye{100 g}`) now keeps the first base and raises a `MULTIPLE_BAKERS_PERCENTAGE` warning for the others instead of aborting compilation and hiding all diagnostics.
- 6abae89: **Kitchen & Analyzer**: Unresolved shopping list entries (shares and ratios with a missing or weightless target) are now built from parsed values rather than copied from source text, so `gram format` no longer alters them:
  - Ratios drop trailing zeros, extra spaces, and a denominator of 1 (`15 g / L @&water`).
  - Shares preserve the decimal separator written by the author (`12,5% of flour`).
- 3080adf: **Kitchen, Analyzer & i18n**: Small quantities are no longer stored as zero across scaled amounts, shopping totals, resolved ratios, and standardized weights:
  - Stored values keep two decimals as before, but never fewer than two significant digits (`0.02 kg` divided by 10 stays `0.002 kg`, and a ratio weighing `0.0047 g` keeps its weight).
  - Adds `roundQuantity` in `@gram-lang/i18n` (re-exported by `@gram-lang/kitchen`).
- Updated dependencies [9af07c9]
- Updated dependencies
- Updated dependencies
- Updated dependencies [3080adf]
  - @gram-lang/i18n@1.5.1
  - @gram-lang/parser@1.5.1
  - @gram-lang/scheduler@1.5.1

## 1.5.0

### Minor Changes

- 073d4f1: **Parser & Kitchen**: An ingredient or intermediate quantity can now be written as a sum or difference of terms (`@flour{1 cup + 1 tbsp}`, `@sugar{1 cup - 2 tbsp}`, `@butter{1 cup + 20 g}`, `&dough{1 kg + 200 g}`):
  - Supports any number of `+`/`-` terms (including fractions and ranges) on ingredients, composite parents (`<@oranges{1 lb + 4 oz}`), and intermediates (including `@use` base yields); scaling multiplies each term, and `gram import` now preserves multi-measure sums instead of folding them into decimals.
  - Steps and section ingredient lists keep sums as written (`100 g + 100 g`), while scaled amounts format cleanly for cooking (`2 cup + 2 tbsp`, `2.4 kg`); compiled JSON stores terms in `parts` (with `minus: true` for subtraction) and totals in `qty`/`unit` (or full text in `unit` for mixed unit kinds).
  - Invalid sums (missing unit, percentage, multiplication, subtracting a range or across unit kinds, zero total) raise `INVALID_QUANTITY` with a suggestion in `data`; `OZ_AFTER_VOLUME` flags `oz` after a volume (`{1 cup + 2 oz}`), and `INVALID_UNIT` suggests a sum for adjacent quantities (`{1 kg 200 g}`).
  - Masses and nutrition weigh each term individually (returning no mass if any term cannot be weighed), `gram diff` shows formatted quantities via `fromText`/`toText`, `@gram-lang/renderer` exports `formatUsageQuantity`, and `@gram-lang/i18n` exports `termsTotal`, `mergeTerms`, `formatTerms`, and `Term`.
- e0f8fbf: **Parser & Kitchen**: Decimal numbers can now be written with a comma as well as a point (`{1,5 kg}` and `{1.5 kg}`):
  - Supported in all braced numbers (ingredients, ranges, relative quantities, cookware, temperatures, timers, and section anchors) and displayed in the reader's locale.
  - Commas followed by exactly three digits (`{1,000 g}`) are still read as decimals (`1 g`), with a new `AMBIGUOUS_NUMBER` warning in case a thousand was intended (while `{1.000 kg}` remains `1 kg` without warning).
  - `gram format` trims trailing zeros after a comma (`{1,50}` → `{1,5}`) while keeping `{1,000}` as written.
- 8d1b62e: **Parser & Kitchen**: Timers and section anchors now support natural duration syntax in English and French, with or without spaces:
  - Accepts compound durations (`~{1h30}`, `~{1 hr 30 mins}`, `~{1 heure 30}`, `~{1h + 30min}`, `~{2min30}`), clock notation (`~{1:30 h}`, `~{0:04:30}`), primes (`~{5'30"}`, `~{10'}`), ranges (`~{1h30-2h}`, `~{45 min - 1 h}`), section anchors (`~{-1h30}`, `~{-1j 12h}`), and aliases like `hr`, `hrs`, and `mn`. `gram import` now outputs these natural forms and avoids ambiguous notations like `~{1:30}`.
  - Ambiguous or invalid durations (`~{1:30}`, `~{1h75}`, reversed ranges) raise `INVALID_DURATION` with a suggested fix and are excluded from total time; anchor warnings now point directly to the anchor.
  - Compiled timers store the source text in `raw` and total minutes in `minutes` (normalizing `quantity`/`unit` to the smallest written unit for new forms) and are scheduled like any other timer.
  - Exposes `parseDuration` (`@gram-lang/i18n`) and `readAnchor` (`@gram-lang/kitchen`), and adds `loc` to AST section anchors.
- a9e6231: **Kitchen & Rendering**: The shopping list merges repeated quantities of an ingredient wherever possible:
  - Units from the same measuring system combine onto one line in natural cooking units (`1 cup` and `2 tbsp` become `1 cup + 2 tbsp`; `1 kg` and `200 g` become `1.2 kg`), reducing mixed-unit warnings and supporting `gram scale --target`.
  - Different measuring systems (`1 cup` and `100 ml`) or unit kinds (volume and weight) stay on separate lines.
  - Ranges add by their bounds (`2-3 g` and `200 g` become `202-203 g` instead of `202.5 g`).
  - In compiled JSON, merged entries store the total in the smallest unit written (`18 tbsp`, `1200 g`) and, for ranges, keep the midpoint in `qty` alongside a new `range` field.
- f91ec4e: **Parser & Kitchen**: Steps can now mark inline target states with an optional glued verification note (`Whisk until ={ribbon stage}(the batter falls back in a continuous ribbon).`):
  - Only the state sits inside `={…}`, with an optional single-line note attached to `}`; unclosed or empty `={` raises a syntax error, and braceless `@ingredient` names end before a target state (`@salt until ={taste}`).
  - Compiled steps emit a `checkpoint` token (`state`, plus optional `note`) without affecting scaling, scheduling, or the shopping list.
  - Rendered across HTML, Markdown, plain text, and print views; `gram cook` shows checkpoints below each step and reminds you when a step timer rings.
  - `gram diff` tracks added, removed, and changed target states, `gram import` preserves them from sources, and editors highlight them.
- 238e012: **Parser & Kitchen**: Temperatures can now carry a glued parenthetical note for oven mode or probe placement (`^{160°C}(fan)`, `^oven{180°C}(grill)`, `^{63°C}(internal)`, `^{high heat}(covered)`):
  - Only parentheses touching `}` on the same line are parsed as a note; spaced parentheses remain plain step text.
  - Displayed alongside the temperature in HTML, Markdown, plain text, print, and `gram cook` (which now formats temperatures consistently, including word-based ones like `^{high}`).
  - Adds an optional `note` field on AST and compiled JSON temperatures, tracks note changes in `gram diff`, and exports `formatTemperature` from `@gram-lang/renderer`.
  - `gram import` preserves oven modes as temperature notes rather than leaving them in prose.
- d5fe9c3: **Parser, Kitchen & Analyzer**: Ingredients, intermediates, and timers can now be written as unit ratios:
  - Supports ratios across units or counts on ingredients (`@eggs{1 / 100 g @&flour}`, `@salt{15 g / 1 L @&water}`), homemade preparations (`&stock{250 ml / 100 g @&rice}`, plus percentages like `&stock{250% @&rice}`), and proportional timers (`~{15 min / 500 g @&roast}`, `~{4 min / @&cutlet}`).
  - Resolves compatible units at compile time and cross-family ratios via the ingredient database; incompatible or zero-denominator ratios raise `RELATIVE_QUANTITY_UNKNOWN_MASS` (with `reason`) or `INVALID_QUANTITY` (`reason: "zeroRatioDenominator"`) instead of guessing.
  - Whole-use references to a section preparation (`Roll out the &dough`) now estimate mass from the producing section, while step-produced intermediates (`Mix … ->&dough`) require an explicit amount (`reason: "stepProducer"`); warnings and formulas in imported bases display original author names rather than internal aliases.
  - Scaling a recipe re-resolves all ratios and recomputes the schedule, total times, and shopping list.
  - Views display resolved ratios in tooltips, and the language server provides syntax highlighting, target completion, intermediate renaming, hover previews, and inlay hints.

### Patch Changes

- 7d15360: **Analyzer & Kitchen**: Percentages inside alternatives (`@butter{10% @&flour}|@oil{8% @&flour}`) are now resolved per option (including references to earlier options in the same group) without summing across alternatives, and `detectCycles` now traverses alternative formulas.
- f4c6943: **Kitchen**: Percentages on composite parents (`@eggs{3}<@box{50% @&flour}>`) now raise `INVALID_QUANTITY` (`reason: "relativeNotSupported"`) instead of being silently dropped.
- 92bec33: **Kitchen**: Fixed relative quantities targeting a step-declared intermediate (`->&dough`) in an earlier section falsely raising `VARIABLE_NOT_FOUND`.
- 4d4b12e: **Kitchen & Rendering**: Fixed text-only quantities (`@sel{une pincée}`, `@pepper{to taste}`) disappearing from steps, section ingredient lists, and shopping lists (stored in `variable_entries` in compiled JSON).
- 4d5f79f: **Parser & Kitchen**: Fractions with a zero denominator (`@flour{1/0 cup}`) now raise `INVALID_QUANTITY` (`reason: "zeroDenominator"`) and drop the invalid number (preserving it in AST `invalidNumber`) instead of silently misreading it.
- Updated dependencies [9c86b70]
- Updated dependencies [073d4f1]
- Updated dependencies [e0f8fbf]
- Updated dependencies [8d1b62e]
- Updated dependencies [f91ec4e]
- Updated dependencies [238e012]
- Updated dependencies [0fa8c95]
- Updated dependencies [55188fc]
- Updated dependencies [d5fe9c3]
- Updated dependencies [4d5f79f]
  - @gram-lang/scheduler@1.5.0
  - @gram-lang/parser@1.5.0
  - @gram-lang/i18n@1.5.0

## 1.4.2

### Patch Changes

- 3ecc785: **Kitchen, Analyzer, Renderer & CLI**: Fixed lost, split, or skipped ingredient quantities across shopping lists, views, and diffs:
  - Shopping lists now merge different spellings of the same unit (`1 cup` and `2 cups`, `1 c.à.s` and `2 tbsp`) onto a single line, which also makes those ingredients work again with `gram scale --target`.
  - The HTML view now displays every quantity when an ingredient uses multiple units in the same section (`100 g + 1 cup`), instead of showing only the first.
  - `gram shop` no longer drops ingredients whose quantity cannot be computed (such as a percentage of a missing intermediate) and lists them as written.
  - `gram diff` now compares each unit separately when an ingredient appears in multiple units, and ignores changes that only affect how a unit is spelled.
- Updated dependencies [6620c24]
  - @gram-lang/parser@1.4.2
  - @gram-lang/i18n@1.4.2
  - @gram-lang/scheduler@1.4.2

## 1.4.1

### Patch Changes

- efbb381: **Kitchen**: Split quantities across two units (`@flour{1 cup 5 tbsp}`) or prefixed with words (`@flour{about 200g}`) now raise an `INVALID_UNIT` warning instead of being misread or dropped when scaling (while unit-only descriptors like `{1 tin of 400 g}` or `{a pinch}` remain valid).
- Updated dependencies [7fbd5c6]
- Updated dependencies [2327de6]
- Updated dependencies [4608f96]
  - @gram-lang/i18n@1.4.1
  - @gram-lang/parser@1.4.1
  - @gram-lang/scheduler@1.4.1

## 1.4.0

### Minor Changes

- **Scheduler**: The planning engine now lives in its own package, `@gram-lang/scheduler`, which `@gram-lang/kitchen` uses. Compiled recipes keep every field published in 1.3.0, and everything `@gram-lang/kitchen` exported before is still exported from it:

  - `layout(tasks, { miseEnPlace, rests })` lays a recipe's list of tasks out on a timeline, for any mise en place plan and any choice of waits, and reports what cannot work (a time paradox, a track contention, a working day pushed before its 24 hours)
  - `project(recipes, context)` places a recipe on the calendar from a serving time, a time zone and when the cook is available; it stretches or shortens the waits written as a range so the cook's own work avoids the night, and reports what it could not fix
  - `runSheet(plan)` groups a plan into the days of the recipe, the visits to the kitchen (with the sections each one cooks and how early it could be done) and the waits that go on without the cook
  - `findServeTimes()` ranks the serving times that work over a range of days, with the reasons of the others, and `earliestServe()` gives the first one that works if the cook starts now
  - `parseAvailability()`, `parseMealTimes()` and the other readers of a project's settings (`08:00-22:00`, `fri=18:00-22:00`, `2026-10-09=none`) are shared by the CLI and the editor

- **Kitchen**: Recipes now know when each part of the mise en place should happen:

  - New fields on the compiled recipe: `miseEnPlace` (how long each section's own preparation takes), `tasks` (the list of tasks and what each one waits for), `schedule` (a default timeline, with the preparation right before each section and the shortest rests), `days` (the working days of a timeline) and `generator` (the version that compiled it). A recipe with no step at all now has a preparation time of 0
  - Any other timeline comes from the same list, without compiling again: all the preparation at the start (`upfront`) or at the start of each working day (`perDay`), with the shortest, middle or longest of every rest written as a range (new `layout()`, from `@gram-lang/scheduler`)
  - A timer is exact (`~_{12h}` lasts exactly 12 hours); a rest written as a range (`~_{12-24h}`) is planned on its shortest figure unless you pick another, and an active timer written as a range (`~{20-25min}`) on its longest, so dinner is never late. Only an anchor in days (`~{-1d}`) opens a working day
  - New warnings: `DAY_OVERFLOW` flags a working day pushed before its 24 hours by a long rest, `DURATION_OUT_OF_RANGE` flags a duration over 1000 years (capped, instead of breaking the timeline with `0`, `Infinity` or `NaN`), and a `PASSIVE_OVERLAP_SAME_COOKWARE` notice flags two passive timers that overlap on the same cookware with no named track in common
  - An intermediate (`&dough`) is gathered in the section that uses it, and JSON compiled before 1.4.0 still gets a total and idle time in the renderer outputs, the editor hint and `gram diff`

  **Deprecated**

  - Kitchen: `steps[].timings` and `steps[].backgroundTasks`, removed in 2.0.0. Read the `step` and `passive` blocks of `schedule.blocks` instead
  - Kitchen: `metrics.totalTime` and `metrics.idleTime`, removed in 2.0.0. Read `schedule.totalTime` and `schedule.idleTime` instead (the old `metrics.totalTime` is the total with every preparation first: `layout(tasks, { miseEnPlace: "upfront" })` gives the same number unless the recipe has intermediates, which it prepares once they exist)
  - Kitchen: `metrics.activeTime`, removed in 2.0.0. Read `schedule.activeTime` instead (a timer written as a range counts as its average in `metrics.activeTime`, and as its longest figure in the schedule)
  - Kitchen: `metrics.activeBreakdown`, `metrics.prepBreakdown` and `metrics.totalBreakdown`, removed in 2.0.0. Use `miseEnPlace` and `schedule` instead
  - Kitchen: the `breakdown` returned by `calculatePreparationTime`, removed in 2.0.0 (the function then returns `{ total }`, so code reading `total` is unaffected). Read the `items` of `computeMiseEnPlace()` instead
  - Kitchen: reading the old `metrics` fields when compiled JSON has no `tasks` (JSON compiled before 1.4.0), removed in 2.0.0. Compile your recipes again with 1.4.0 or later
  - Everything above keeps working, with the same values, until 2.0.0. The Deprecated features page shows what to change for each of them: https://gram-lang.org/docs/how-to/deprecations/

### Patch Changes

- **Kitchen**: Scaling an already compiled recipe (`applyScale`) now also scales the quantity a step quotes for an intermediate (`Use &dough{100g}`), so it gives the same result as compiling the recipe with that scale factor
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - @gram-lang/scheduler@1.4.0
  - @gram-lang/i18n@1.4.0
  - @gram-lang/parser@1.4.0

## 1.3.0

### Patch Changes

- 95698cc: **Modules & Rendering**: Intermediates declared inside imported modules now show the name you wrote (for example `pressed`) instead of an internal path like `tofu$marinated$pressed`, in `gram view`, HTML and Markdown output.
- Updated dependencies [95698cc]
- Updated dependencies [fac320b]
  - @gram-lang/parser@1.3.0
  - @gram-lang/i18n@1.3.0

## 1.2.1

### Patch Changes

- Updated dependencies [c8c4d49]
  - @gram-lang/i18n@1.2.1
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
- c31a583: **Parser & Kitchen**: Composite ingredients written with a short, generic child name (like `@juice<@lemon`) are now protected against a silent ingredient-database mix-up:
  - The compiler now warns when the same short composite name (e.g. "juice") is drawn from two different parents within one recipe (lemon in one step, orange in another) — until now this went unnoticed and the two usages silently shared one entry in the ingredient database.
  - `gram db sync` reports the same conflict across your whole recipe collection, so two unrelated recipes that happen to use the same generic composite name don't overwrite each other's nutrition and density data.
  - The AI recipe importer (`gram import`) now writes composite ingredients with their full name (e.g. "lemon juice") instead of a short generic one, so newly imported recipes don't create this conflict in the first place.

### Patch Changes

- 9331a4b: **Parser & Kitchen**: Fixed `gram scale` (and any other caller that re-scales an already-compiled recipe) silently leaving alternative ingredient groups (`@butter|@margarine`) and composite parent-draw quantities (`@egg-yolks{2}<@eggs{3}`) unscaled.
- f617b4c: **Parser & Kitchen**: Improved clarity and tone for diagnostic messages and revised severity tiers:
  - Reworded compiler and module diagnostic messages to provide actionable guidance and avoid alarmist phrasing for standard culinary approximations.
  - Reclassified non-critical notices (`MISSING_MACROS`, `UNKNOWN_MASS`, `TRACK_CONTENTION`) to `info` severity so they do not clutter warning counters.
  - Enhanced Playground and editor diagnostic styling with dedicated color schemes for errors (red), warnings (amber), and notices (blue).
- aaf8cee: **Parser & Kitchen**: Fixed a false circular reference warning when multiple sections used percentage-of formulas on same-named ingredients by scoping cycle detection per section.
- Updated dependencies [f617b4c]
- Updated dependencies [2bab3cd]
- Updated dependencies [8a4056b]
  - @gram-lang/i18n@1.2.0
  - @gram-lang/parser@1.2.0

## 1.1.0

### Patch Changes

- b3a509a: **Parser & Kitchen**: Fixed an issue where multi-word composite ingredients marked with `&` (e.g. `@juice{1}<@&unwaxed lemon{}`) were duplicated in the shopping list instead of being combined into a single purchase item.
- Updated dependencies [b3a509a]
- Updated dependencies [fbb7511]
  - @gram-lang/parser@1.1.0
  - @gram-lang/i18n@1.1.0

## 1.0.1

### Patch Changes

- @gram-lang/parser@1.0.1
- @gram-lang/i18n@1.0.1

## 1.0.0

### Major Changes

- Gram v1.0.0 Official Launch! 🎉

  This milestone release marks the official 1.0.0 launch of Gram:

  - **Brand-New Website & Documentation**: Rebuilt using Astro and Starlight with refined guides and an integrated blog.
  - **Refreshed Visual Identity**: Brand-new logo.
  - **Infrastructure & Stability**: Monorepo stability, test coverage, and migration to self-hosted Forgejo (`git.gram-lang.org`) mirrored to GitHub and Codeberg.

## 1.0.0-beta.5

### Patch Changes

- 7c83cf8: The compiler now detects indirect circular dependencies between section intermediates (e.g. section A's result depends on section B's, whose result depends back on section A's) and reports a `CIRCULAR_REFERENCE` warning for each one — previously only a direct self-reference was caught.
- dcaadd7: Removed all uses of `any` from the compiler's internal types, replacing them with the real shapes already exported by the package (`Usage`, `CompositeItem`, `StepToken`, etc.), and cleaned up dead code paths in shopping-list aggregation.
- 0c2e818: Scaling a recipe by an extreme factor now fails with a clear error instead of silently producing `Infinity` (serialized as `null` in the output JSON). Scaled quantities are also rounded consistently, including a composite ingredient's total, so results no longer show float noise like `110.00000000000001`.
- 943e9f8: Scaling a fraction quantity (e.g. `1/2 cup`) no longer produces a malformed value in the compiled JSON (`{"type": "fraction", "value": 1}` with no numerator/denominator) — it's now correctly represented as a plain numeric quantity.
- 24a108c: Fixed several compiler correctness bugs:

  - An empty section (or one containing only a comment) between two sections with steps used to break ALAP scheduling: the step right after the gap could get scheduled to overlap a timer still running from before the gap. It now correctly chains past the gap.
  - `applyScale()` (used by `gram scale` and the playground) now scales cookware quantities. Previously it only scaled cookware "by accident" when called from inside `compile({ scaleFactor })`, so `applyScale(compile(recipe), factor)` silently left cookware unscaled.
  - A timer with an unrecognized time unit (e.g. `~{3 bananas}`) or a missing unit no longer silently contributes a fabricated duration to the recipe's total/active time. Both now raise a warning instead, matching how temperatures and retro-planning already behave.
  - Timer units are now displayed consistently (e.g. always "min", never a mix of "min"/"mins"/"minutes" for the same physical duration in the same recipe).

- 970c32b: Fixed a spurious `TRACK_CONTENTION` warning on the ordinary, intended use of named passive tracks (`~_name{...}`) — chaining several steps on the same physical resource (an oven, a fridge shelf) back-to-back no longer warns just because nothing else linked those steps together. The scheduler now understands that shared-track ordering the same way it already understands `&intermediate` dependencies, so the warning only fires when a real, unforeseen conflict remains.
- 23e4286: `ASTNode` is now a fully exhaustive, discriminated union that matches what the parser actually produces (`CompositeAST`, `QuantityAST`, `TextQuantityAST`, and `RelativeQuantityAST` were previously missing from it), and composite ingredients (`<@parent`) now carry source location info like every other node.

  Making these types honest surfaced and fixed three real bugs in the language server: outline (document symbols), syntax highlighting (semantic tokens), and go-to-definition/rename/hover (reference and intermediate lookups) could silently miss or crash on content that isn't wrapped in a `## Section` header — a recipe with no headers at all, or with a comment before the first header.

- d61d786: `QuantityValueAST` (the parser's internal representation of a parsed number/fraction/range) is now a proper discriminated union instead of a flat interface with every field optional. This is an internal type-safety improvement with no behavior change — it's what would have caught, at compile time, a real bug fixed earlier in `diffRecipes` (checking `qty.from`/`qty.to`, fields that never existed on any variant).
- Updated dependencies [9553678]
- Updated dependencies [68a2a45]
- Updated dependencies [23e4286]
- Updated dependencies [901e90e]
- Updated dependencies [064ba9f]
- Updated dependencies [b1aa8db]
- Updated dependencies [79d835c]
- Updated dependencies [d61d786]
  - @gram-lang/parser@1.0.0-beta.5
  - @gram-lang/i18n@1.0.0-beta.5

## 1.0.0-beta.4

### Major Changes

- 68365c4: Section retro-planning (e.g. `## Section ~{-2h}`) now enforces a strict signed-duration syntax instead of accepting arbitrary free text, preventing invalid timeline calculations. Added support for the `d` (day) time unit.

### Minor Changes

- 06039f2: Added support for ALAP (As Late As Possible) scheduling. Passive timers and their dependencies are now natively pushed backwards from the end of the recipe, ensuring ingredients are prepared just-in-time rather than sitting idle on the counter. Also introduces two new compiler warnings for timeline conflicts: `TIME_PARADOX` and `TRACK_CONTENTION`.
- fc47a86: Renamed the `cookTime` metric to `idleTime` across the ecosystem to better reflect hands-off wait time. Additionally, passive timers sharing the same name are now automatically sequenced one after another on the same background track.

### Patch Changes

- 7487b09: Fixed the display of alternative ingredient and cookware groups (`@egg|@tofu`). They now correctly render inline as a single joined line in shopping and section lists, rather than being dropped or rendered as oddly-wrapped sub-lists.
- 0bee2b2: Added support for bare single-word children in composite ingredients (e.g., `@juice<@lemon`), and allowed independent preparation instructions on the parent side. Fixed section ingredient lists silently dropping the parent reference.
- aa0c082: Fixed a bug where scaled fractions (e.g., when doubling a recipe) would incorrectly display their original, unscaled text values in section ingredient lists instead of the correctly multiplied amount.
- c1c9b53: Fixed section and mise-en-place ingredient lists displaying raw database slug IDs (e.g., `oeufs`) instead of their correct, localized display names (e.g., `œufs`).
- 55430e4: Added detailed per-contribution time breakdowns (Active, Prep, Total) to compiled recipe metrics, and surfaced them as explanatory tooltips on the time summary badges in the HTML renderer.
- Updated dependencies [0bee2b2]
- Updated dependencies [e659677]
- Updated dependencies [fc47a86]
- Updated dependencies [68365c4]
- Updated dependencies [68365c4]
- Updated dependencies [55430e4]
  - @gram-lang/parser@1.0.0-beta.4
  - @gram-lang/i18n@1.0.0-beta.4

## 1.0.0-beta.3

### Patch Changes

- Updated deployment configuration to automate npmjs packages publication
- Updated dependencies
  - @gram-lang/i18n@1.0.0-beta.3
  - @gram-lang/parser@1.0.0-beta.3

## 1.0.0-beta.2

### Major Changes

- 8dc9c60: feat!: validate and normalize temperature units, add a shared warning severity map, and fix accented/non-Latin ingredient slugs

  **Kitchen:**

  - `warningSeverity`: a new exported map to separate structural errors from recoverable warnings.
  - Temperature units are now validated and normalized to canonical `°C`/`°F`.
  - `slugify` now preserves non-Latin letters via `\p{L}`/`\p{N}`.

  **Analyzer:**

  - Fixed `parseDensityOverrides` name normalization for accented ingredient names.

### Minor Changes

- e192fe2: Add `round2(value: number): number`, exported from `@gram-lang/kitchen`. It centralizes the 2-decimal rounding rule (`parseFloat(x.toFixed(2))`) previously duplicated across kitchen, analyzer, and renderer, giving quantity/mass rounding a single documented implementation. No observable output changes — same rounding rule as before, just in one place.
- a46c24f: Upgraded all monorepo dependencies to their latest versions and implemented a TypeScript 7 dual setup for faster typechecking while preserving compilation toolchain compatibility. Fixed type errors arising from Node 26 and VS Code LSP v10 updates.

### Patch Changes

- 0aec389: Fix `_usageId` leaking a global counter across separate `compile()` calls in the same
  process (affected the language server and `gram scale`'s parallel compiles, making ids
  non-deterministic for an unchanged recipe). Fix nutrition analysis always reporting
  `isEstimate: true` regardless of actual data precision. Fix the section mass badge in
  HTML output missing its scale icon.
- d837da3: Fixed a bug in `applyScale()` where scaled quantities were incorrectly squared instead of multiplied for inline step ingredients, resulting in incorrect values (e.g., displaying `800g` instead of `400g` when using `--scale 2`). The aggregated shopping list was unaffected.
- f5f1efe: chore: declare `sideEffects: false` so bundlers can tree-shake unused exports from these packages

  No package previously declared this, so third-party bundlers had to assume every module might have side effects and couldn't safely drop unused code.

- 0ccfc99: Compiler warnings (`CompilationResult.warnings`, `NutritionMetrics.warnings`) are now
  always structured `Warning` objects (`{ code, message, item?, loc?, section? }`) instead
  of sometimes being plain strings depending on call order — a latent inconsistency that
  could previously produce `"[object Object]"` in some rendered output. `Usage.composite`,
  `Usage.options`, and `ProcessedStep.content` are now properly typed instead of `any`.
  Also fixes range-based timer quantities (e.g. `~{5-10min}`) never displaying correctly
  in `gram diff` output, due to a pre-existing typo checking non-existent fields.
- Updated dependencies [404198a]
- Updated dependencies [f5f1efe]
- Updated dependencies [6eab9b3]
- Updated dependencies [e55940f]
- Updated dependencies [a46c24f]
  - @gram-lang/parser@1.0.0-beta.2
  - @gram-lang/i18n@1.0.0-beta.2

## 1.0.0-beta.1

### Major Changes

- a1e6fe9: refactor: rename `isAsync` to `isPassive` to align with domain terminology

  To better align the codebase with the actual domain model of a kitchen, the "asynchronous" timer concept has been completely renamed to "passive". This introduces the following breaking changes for tool builders:

  - **AST**: The `TimerAST` node property `isAsync: boolean` is now `isPassive: boolean`.
  - **CSS**: The `.timer.async` class generated by the renderer has been renamed to `.timer.passive`.
  - **Kitchen Metrics**: All internal variables and comments referring to `async` background tasks have been updated to `passive`.

### Minor Changes

- a244341: Major overhaul of the documentation and playground infrastructure:

  - **Documentation Rewrite & i18n**: The documentation has been completely rewritten, thoroughly verified, and is now fully translated into French (in addition to the English version).
  - **Advanced Vue 3 Playground**: The legacy playground has been removed and rebuilt from the ground up using Vue 3. This new version is directly integrated into the documentation and introduces powerful new features, including recipe scaling and baker's math.

- fbe648e: Improve ingredient preparation tracking and display.

  - **Kitchen**: `aggregateSectionIngredients` now groups ingredients by both `id` and `preparation`, creating separate entries for the same ingredient if it requires different preparations (e.g. cold vs melted).
  - **Renderer**: A new `formatMode` option in the render context controls preparation rendering. Preparations remain visible in inline text to prevent information loss. In the section's ingredient list (Mise-en-place), they are cleanly displayed with an em-dash. In the global shopping list, they remain hidden.

- 2476140: Added a centralized `ScaleEngine` in `@gram-lang/kitchen` to make recipe scaling (`--scale`) and Baker's Percentage math safer and more consistent everywhere.

  - **@gram-lang/kitchen**: New `resolveScaleFactor()`/`applyScale()` API validates a `--scale` target before computing a factor — rejecting fixed (`@=`) ingredients, relative quantities, ingredients only used inside a sub-recipe, ingredients inside an alternative-ingredient group, and ingredients split across incompatible units, with a clear error instead of a silently wrong number. A sub-recipe's own total (e.g. "2 lemons") is itself a valid scale target. Scaling is now a pure operation (never mutates the original recipe), and the compiled recipe now carries an explicit `scaleFactor` field. Covered by a new unit test suite.
  - **@gram-lang/analyzer**: Fixed the `@*` Baker's-reference auto-detection (it silently never matched before), and it now refuses to use a relative-quantity ingredient as the 100% base instead of computing bogus percentages. The enriched JSON AST now natively includes a `bakersPercentage` field for all ingredients if a reference ingredient is declared or passed via the `bakersReference` option. `convertUnit()` now accepts an optional density (g/mL) to bridge mass ↔ volume conversions; new `resolveIngredientDensity()` and `parseDensityOverrides()` helpers resolve that density from a recipe's `densities:` frontmatter. Also includes a critical null-safety fix when parsing recipes containing standalone comments.
  - **@gram-lang/renderer**: Natively supports formatting Baker's Percentages provided by the analyzer (for HTML and Markdown exports, and the Playground), removing its legacy calculation logic. Fixed `gram print --bakers-math-only` having no effect.
  - **@gram-lang/cli**: The CLI now cleanly acts as a presentation layer for Baker's Math, reading percentages directly from the AST. Added `--bakers-math`, `--bakers-reference`, and `--bakers-math-only` flags to the `view`, `print` and `export` commands. `--scale id=value` now supports same-family unit conversion and cross-family conversion when a density is available; suggests the closest matching ingredient name on a typo; no longer shows corrupted comparison rows for an ingredient split across multiple units in `gram scale`.

### Patch Changes

- e6cf842: Refined formatting and mass normalization for relative quantities:

  - **Cleaner Display**: Relative quantities are now seamlessly displayed without internal `@` or `&` markers (e.g., `125% of lemon juice`). The redundant formula brackets `[125% of...]` have been removed from inline instructions.
  - **Robust Shopping List Aggregation**: The compiler (`@gram-lang/kitchen`) now strictly tracks ingredient lineage using `_usageIds`. This allows the analyzer (`@gram-lang/analyzer`) to flawlessly compute exact masses for complex items in the shopping list without confusing standard ingredients and their alternatives.
  - **Shopping List Accuracy**: When mass normalization is enabled, the shopping list will now accurately display the fully resolved physical mass for relative quantities (e.g., `sugar (156 g)`) instead of falling back to the formula string.

- 3f7bc5d: Fixed an issue in the parser where composite ingredients without braces (e.g., `<@lemon,`) would incorrectly consume subsequent text on the same line, causing missing ingredients and breaking relative quantity resolutions.
- 979f32b: Fix total recipe time calculation when using background timers

  Previously, the compiler did not wait for passive tasks (like resting dough in the fridge) to finish before letting you use the result. This caused the estimated "Total Time" to be unrealistically short. The engine now properly understands dependencies and waits for intermediate preparations to be fully ready before proceeding to steps that need them.

- Updated dependencies [a244341]
- Updated dependencies [1eafa64]
- Updated dependencies [a1e6fe9]
- Updated dependencies [6013e64]
- Updated dependencies [3f7bc5d]
  - @gram-lang/parser@1.0.0-beta.1
  - @gram-lang/i18n@1.0.0-beta.1

## 1.0.0-beta.0

### Major Changes

- 2dcd766: Introduction of the official GRAM CLI (`@gram-lang/cli`), a comprehensive command-line tool to manage, compile, and interact with your recipes.

  **Project & Recipe Management:**

  - **Project Setup**: `gram init` safely scaffolds a `.gram` environment, including interactive AI provider setup (Google, OpenAI, Anthropic, Ollama) and secret management.
  - **Automated Import**: `gram import` scrapes recipes from any URL and uses AI to flawlessly translate and convert them into native `.gram` syntax.
  - **Validation & Compilation**: `gram check` instantly validates syntax and database integrity. `gram build` compiles recipes to robust JSON with full physical and nutritional enrichment.
  - **Smart Scaling & Diff**: `gram scale` dynamically resizes recipes (e.g., `--scale flour=300g`) with a visual before/after comparison. `gram diff` provides a semantic "git diff" for cooking, tracking changes in quantities, timings, and steps.
  - **Export & Print**: `gram print` generates a beautifully typeset A4 HTML recipe card. `gram export` converts recipes to clean Markdown or static HTML.
  - **Auto-formatting & Watcher**: `gram format` automatically enforces `.gram` language styling standards. `gram watch` provides real-time validation upon saving.

  **Interactive Cooking & Daily Use:**

  - **Terminal Cooking Assistant (`gram cook`)**: A step-by-step interactive TUI (Terminal User Interface) that guides you through the recipe, featuring a dynamic ingredient checklist and live background timers.
  - **Smart Shopping List (`gram shop`)**: Aggregates ingredients across multiple recipes, automatically converting volumes to masses and sorting them by supermarket aisle.
  - **Recipe Search (`gram suggest`)**: An alias-aware search engine to find recipes based on your available ingredients (e.g., `--with "butter, eggs" --without "milk"`).
  - **Rich Terminal Preview (`gram view`)**: Renders recipes directly in the terminal with color coding, active timers, and nutritional tables.

  **AI-Powered Database Management (`gram db`):**

  - **Smart Database Sync & Enrichment**: `gram db sync` automatically tracks new ingredients across your project. `gram db enrich` uses AI to automatically fill in missing densities, unit weights, categories, and nutrition facts.
  - **Semantic Linting & Conflict Resolution**: `gram db lint` uses AI to detect plural mistakes and semantic duplicates (e.g., `scallion` vs `green onion`). `gram db merge` handles conflicts when integrating external community databases.

### Minor Changes

- 6e95e35: The `@gram-lang/compiler` package has been renamed to `@gram-lang/kitchen` to fully embrace the Gram language's domain identity.
- 79105ce: Complete overhaul of the VS Code Extension with Language Server, Live Preview, and advanced assistance

  **Major New Features:**

  - **Full Language Server (LSP)**: The extension now ships with a complete language server. All advanced features activate instantly upon opening a `.gram` file.
  - **Dynamic Live Preview**: A side-by-side WebView panel displaying the real-time HTML render of the recipe as you type.
    - Gracefully handles syntax errors via a visual fallback.
    - Integrates the official Playground styles for perfect consistency.
  - **CodeLens & Inlay Hints**:
    - **Inlay Hints**: Displays the cumulative total time in gray next to section titles.
    - **CodeLens**: Clickable buttons `▶ Preview` and `📊 Macros` above the main recipe title for quick access.

  **Ingredient Database & Nutrition:**

  - **Automatic Loading**: Automatically detects and loads `.gram/ingredients.yaml` from the workspace root (or via the path configured in `gram.ingredientDatabase.path` settings). Optimized indexing (O(1)) for maximum performance.
  - **Seamless Plural Management**: The extension silently handles plurals (e.g., `@carrots{3}` will automatically match `carrot`). No error diagnostics are raised, everything is transparent.
  - **Nutritional Hover & Macros Panel**:
    - Hovering over an ingredient displays a complete nutritional table (calories, proteins, carbs, fats, etc.).
    - The Live Preview integrates a Macros panel (hidden by default) that can be shown via CodeLens, featuring clear visual alerts for ingredients missing data.
  - **Fuzzy Matching "Did you mean?"**: Levenshtein algorithm (distance ≤ 2) suggests corrections if an ingredient is misspelled (e.g., `@tomaato` suggests `@tomato`). Directly integrated into Quick Fix code actions.
  - **On-Hover Unit Conversion**: Automatically converts volumes (ml, tbsp, etc.) to grams when hovering over an ingredient if its density is known in the database.

  **Editing Assistance & Navigation:**

  - **Advanced Contextual Autocompletion**:
    - After `@`: Suggests ingredients and their aliases from the YAML database. Automatically adds curly braces `{}` for multi-word names.
    - After `&`: Suggests only the existing intermediate declarations in the document.
    - Inside `{}`: Suggests canonical units (mass, volume, time) and their aliases (French/English) as soon as a digit is typed.
  - **Smart Navigation**:
    - **Go to Definition** (`Ctrl+Click` / `F12`) on a `&ref` reference to jump to its `->&ref` declaration.
    - **Find All References** (`Shift+F12`) to list all usages of an intermediate.
    - **Rename Symbol** (`F2`) to atomically rename an intermediate (declaration + references).
    - **Outline Panel** showing the hierarchy of sections and elements, with foldable code in the gutter.
  - **Intermediate Hover**: Displays the full text of the step where the intermediate was created.

  **Diagnostics & Code Actions (Quick Fixes):**

  - **Real-Time Diagnostics**:
    - Red underline for an orphaned `&ref` reference.
    - Warning for an unused `->&ref` declaration.
    - Warning if the frontmatter (title) is missing.
  - **Code Actions (💡)**:
    - _Quick Fix_: Insert the missing `title:` in the frontmatter.
    - _Quick Fix_: Remove an unused intermediate declaration.
    - _Quick Fix_: Declare a missing intermediate for an existing reference.
    - _Refactor_: Convert a volume quantity to mass directly in the code.
    - _Refactor_: Replace a misspelled ingredient with the closest Fuzzy match suggestion.

  **Semantic Highlighting, Formatting & Snippets:**

  - **Semantic Tokens**: Regex-based syntax highlighting (TextMate) is replaced by **AST-driven** highlighting. Offers surgical precision for ingredients, timers, temperatures, comments, and nested units (e.g., precise separation of value and unit in `{10g}`).
  - **Auto-formatting (`Alt+Shift+F`)**:
    - Normalization of spaces inside curly braces (`{ 200 g }` → `{200g}`).
    - Normalization of composite ingredients (`@a < @b` → `@a<@b`).
    - Alignment of section titles and tab-to-space conversions.
  - **Built-in Snippets**: Keyboard shortcuts for the basic structure (frontmatter, sections, steps), ingredient variants (`@ing`, `@?`, `@-`), cookware (`#cw`), and timers/temperatures.

- babbb20: Core language update to enforce new syntax adjustments (breaking changes).

  - **Grammar & Parsing**:
    - Made `{}` optional for single-word ingredients.
    - Replaced temperature symbol with `°`.
    - Replaced async timers with `~&{}`.
    - Replaced aliases brackets with `:`.
    - Tightened `<@` with no spaces allowed.
    - Added fixed modifier `=`.
    - Mandatory `@&` inside relative quantities declarations. (e.g: `@water{60% @&flour}`)
    - **Top-Level Support**: Allowed writing comments and recipe steps globally, anywhere in the document (even before the first `## Section`).
  - **Compiler Analysis**:
    - Added `INVALID_MODIFIER_COMBINATION` warnings.
    - Updated AST transformations to support the new modifiers parsing rules and the implicit top-level sections grouping.

- babbb20: Aligned visual tooling and test recipes with the new grammar.

  - **`GramHighlight.ts` (Playground & VSCode)**: Updated all syntax highlighting regular expressions to accurately match the new syntax (new temperature symbols, updated modifiers, etc.).
  - **Examples (`basquaise_chicken.gram`, `lemon_meringue_pie.gram`, `torture.gram`)**: Fully migrated recipe code to comply with the new grammar.

- caf1630: Major architecture refactoring, ESM Migration, performance optimizations and code cleanup
- babbb20: Complete overhaul of the documentation to reflect the new syntax changes.

### Patch Changes

- Updated dependencies [79105ce]
- Updated dependencies [babbb20]
- Updated dependencies [babbb20]
- Updated dependencies [caf1630]
- Updated dependencies [babbb20]
- Updated dependencies [2dcd766]
  - @gram-lang/parser@1.0.0-beta.0
  - @gram-lang/i18n@1.0.0-beta.0

## 0.10.1

### Patch Changes

- Cleaned up and updated dependencies.
- Implemented Turborepo to optimize and simplify project building.
- Updated dependencies
  - @gram-lang/parser@0.10.1
  - @gram-lang/i18n@0.10.1

## 0.10.0

### Minor Changes

- cfda9e1: Refactored unit translation and normalization into a new centralized @gram-lang/i18n package to remove redundancy between the compiler and analyzer.

### Patch Changes

- 705bb45: Migrated to full Bun environment using 'workspace:\*' dependencies
- 3720644: Added Zod to automatically catch invalid data and prevent crashes.
- 63ec5a4: Improved code safety in the compiler by adding strict type checking for recipe elements.
- cdf3181: Introduce a unified `getNumericQty` utility in `utils.ts` to safely extract numeric values from AST Quantity structures (including fractions, ranges, and nested nodes). This fixes a bug where composite child ingredient quantities using fractions (e.g. `@zest{1/2}`) aggregated to zero in the shopping list.
- 05791fd: Cleaned up repetitive code that manages and saves ingredients and cookware.
- 833cfbf: Standardized the warning system to provide consistent and reliable error messages across all tools.
- 919f299: Refactored AST processing for improved maintainability.
- 69870cc: Standardized how recipe elements are identified across the system to prevent typos and errors.
- Updated dependencies [3720644]
- Updated dependencies [63ec5a4]
- Updated dependencies [cfda9e1]
- Updated dependencies [087b78b]
- Updated dependencies [69870cc]
  - @gram-lang/i18n@0.10.0
  - @gram-lang/parser@0.10.0

## 0.9.0

### Minor Changes

- 2963b48: Ingredients states (`@ingredient:state{}`) are removed. While the idea was to better organize the ingredient's database, it just happened to be too confusing to use.
- 2963b48: Ingredient references without quantities (`@&ingredient{}`) are now excluded from section ingredients summaries. This keeps section-level mise en place lists clean by filtering out pure flow instructions (like removing or re-inserting) while preserving separate measured portions.
- 2963b48: Extracted analyzer logic (mass normalization, yield management, nutritional estimation) into its own package. Ingredients database must now be provided by the user.
- 2550f2a: GRAM syntax now also accepts semantic temperatures (e.g: Cook on !{low heat})

### Patch Changes

- 2550f2a: Cleaned repo with removal of /dist folders
- 7f4fa0d: Using changesets to simplify changelog management
- 664ea91: Clarification of global comments for a recipe, to be declared in the front matter as "notes"
