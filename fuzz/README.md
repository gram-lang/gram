# Fuzzing (`fuzz/`)

Private workspace (no published dependency) that feeds mutated versions of every `.gram` snippet in the repository (from `audit`'s `collectCorpus()`) into the parser, kitchen, analyzer, formatter, and linter.

## Running

```bash
bun run fuzz                                   # default run
bun run fuzz --seed <n> --index <i>            # replay a specific violation
bun run fuzz --iterations 200000 --minimize    # long local session with shrinking
bun run fuzz --iterations 50000                # recommended after syntax changes
```

`fuzz/tests/fuzz.test.ts` runs a fixed seed as part of `bun test`.

## Invariants (`fuzz/src/invariants.ts`)

Every invariant is awaited by the runner:

- `getAST` only throws `GramParseError` (never unexpected runtime errors).
- `compile`, `analyze`, and `formatGram` never throw.
- The formatter is idempotent and preserves meaning (`fuzz/src/normalize.ts` lists, with one commented rule each, the differences that are intentional canonicalizations).
- `format-ast-equivalent`: `formatGram(source, { ast })` with the source's own AST produces the same output and changes as without it.
- `lintDocument` (`@gram-lang/modules/lint`) never throws and only returns codes from `allDiagnosticInfo()`.
- `line-endings`: CRLF and CR inputs parse, compile, format, lint, and fix identically to their LF equivalent.
- `scale-no-throw`: `applyScale` (`×0.5`, `×2`, `×3.7`) never throws.
- `scheduler-modes-no-throw`: `layout()` + `runSheet()` under every mise en place × rests combination never throws.
- `diff-reflexive`: `diffRecipes(r, r)` reports no change.
- `mention-copies`: after `compile`, `applyScale` and `analyze`, every copy of a mention in the steps matches its section entry (fields compared whatever their order).
- `temperature-canonical`: after `compile` and `analyze`, every temperature carries `celsius` (and `celsiusRange` on a range) exactly when its number is finite and its unit `°C` or `°F`, finite and equal to `toCelsius` of its quantity and unit.
- `deterministic`: compiling and analyzing the same source twice gives the same JSON.
- `scale-bounds`: after `applyScale` (`×0.5`, `×2`, `×3.7`), every number stays finite and every amount of a mention or of the shopping list stays at or above zero (ratios are not compared: rounding and unit changes move them on purpose).
- `serve-contract`: `tryServeAt` (all day, then mornings and evenings) gives blocks with finite instants that start before they end, and a plan declared feasible ends by the serving time. Plans that may last more than a year are left out (the projection reads the availability day by day).
- `shopping-list-sound`: after `compile` and `analyze`, the shopping list holds only finite numbers and invents no ingredient: every entry, its `usageIds` and the children of a composite come from a mention of the recipe (or carry the database's canonical id, after `analyze`).
- `compose-memory-host`: composing the source as a base behind a small `@use` importer on `createMemoryHost` runs load, compose, compile, finalize, and analyze without throwing.
- Parse + compile + format + lint stay within a time budget.

## Ratchet & regressions

`fuzz/known-failures.json` tracks known violations, each tied to an issue:
- `fuzz.test.ts` fails on any **new** violation, and also on any listed entry whose example **no longer fails**.
- Once a tracked bug is fixed, remove its entry from `fuzz/known-failures.json` and add the minimized input to `fuzz/regressions/`.
- **Never widen `fuzz/src/normalize.ts` to silence a violation you have not understood.**
