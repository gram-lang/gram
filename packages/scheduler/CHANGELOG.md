# @gram-lang/scheduler

## 1.7.2

### Patch Changes

- 58900f6: **Scheduler**: `project()` no longer fails with `Maximum call stack size exceeded` when a recipe has a rest that lasts for centuries.

## 1.7.1

No changes in this release.

## 1.7.0

### Minor Changes

- 5cc4e1b: **Parser, Kitchen, Analyzer & i18n**: Dropped `zod` from the core runtime (`@gram-lang/parser`, `@gram-lang/kitchen`, and `analyze()` now throw `InvalidFactorError` or `TypeError` on invalid options) and added lighter subpaths (`@gram-lang/analyzer/schemas`, `@gram-lang/analyzer/nutrients`, `@gram-lang/i18n/units`, `@gram-lang/i18n/locales`).
  
  **Deprecated**
    - `@gram-lang/scheduler`: `scheduleALAP` is removed in 2.0.0. Call `layout()` instead.
    - `@gram-lang/i18n`: `getAiLanguageInstruction` is removed in 2.0.0. Build the language instruction in your own prompt code.

## 1.6.4

### Patch Changes

- f057d1f: **Licensing**: Clarified licensing across all packages: generated recipe outputs are covered by a GPLv3 output exception (`LICENSE-EXCEPTIONS.md`), and the default stylesheets (`gram.css`, `print.css`, `gantt.css`) are licensed under MIT.

## 1.6.3

### Patch Changes

- c5ecd0b: **Scheduler**: An instant written with `Z` or an offset (`gram plan --now`, the `now` of the run sheet) is now read as strict ISO 8601, like a local date and time already was: an impossible day (`2026-02-30T10:00Z`), `24:00`, an incomplete date (`2026-10-11Z`) or a format only the JavaScript engine knew is refused instead of being rolled over or guessed.

## 1.6.2

No changes in this release.

## 1.6.1

No changes in this release.

## 1.6.0

No changes in this release.

## 1.5.2

No changes in this release.

## 1.5.1

No changes in this release.

## 1.5.0

### Minor Changes

- 9c86b70: **Scheduler, Renderer & CLI**: Clock times can now be entered and displayed in 12-hour (`1:00 PM`) as well as 24-hour (`13:00`) format:
  - `--available`, `--meal-times`, `--serve`, `--find`, their `availability` and `mealTimes` settings, and the editor's serving time accept 12-hour times in any case or spacing (`8am-10pm`, `fri=6pm-12am`, `12:30pm,8pm`, `"2026-10-11 1:00 pm"`), rejecting invalid forms like `13pm`, `0am`, or bare hours.
  - Adds a `clock` view setting (`auto`, `12h`, `24h`) controlling time formatting in the run sheet, serving-time suggestions, and iCalendar descriptions; `auto` (default) follows the reader's locale region rather than the recipe language.
  - Configurable via `--clock` (`gram plan`, `gram export`, `gram print`), `clock` in `.gram/config.yaml` (or global config), `gram.clock` in VS Code, and the playground's Display menu.
  - Adds `locale` support to `prepareViews()`, an `hourCycle` option to run sheets, clock helpers (`formatClock`, `chooseClock`, `resolveHourCycle`, `systemLocale`) in `@gram-lang/renderer`, and `parseTimeOfDay` / `parseLocalDateTime` in `@gram-lang/scheduler` (JSON and ISO data remain unchanged).

## 1.4.2

No changes in this release.

## 1.4.1

No changes in this release.

## 1.4.0

### Minor Changes

- **Scheduler**: The planning engine now lives in its own package, `@gram-lang/scheduler`, which `@gram-lang/kitchen` uses. Compiled recipes keep every field published in 1.3.0, and everything `@gram-lang/kitchen` exported before is still exported from it:

  - `layout(tasks, { miseEnPlace, rests })` lays a recipe's list of tasks out on a timeline, for any mise en place plan and any choice of waits, and reports what cannot work (a time paradox, a track contention, a working day pushed before its 24 hours)
  - `project(recipes, context)` places a recipe on the calendar from a serving time, a time zone and when the cook is available; it stretches or shortens the waits written as a range so the cook's own work avoids the night, and reports what it could not fix
  - `runSheet(plan)` groups a plan into the days of the recipe, the visits to the kitchen (with the sections each one cooks and how early it could be done) and the waits that go on without the cook
  - `findServeTimes()` ranks the serving times that work over a range of days, with the reasons of the others, and `earliestServe()` gives the first one that works if the cook starts now
  - `parseAvailability()`, `parseMealTimes()` and the other readers of a project's settings (`08:00-22:00`, `fri=18:00-22:00`, `2026-10-09=none`) are shared by the CLI and the editor
