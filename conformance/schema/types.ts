// The two roots of the JSON Schema that `generate.ts` writes. A case with no
// `@use` is a particular case of each (no `modules`, no `module` on its
// sections), so one schema per stage covers the whole corpus.
import type {
	ComposedAnalyzedCompilationResult,
	ComposedCompilationResult,
} from "@gram-lang/modules";

/** What `compile()` returns, composed by `finalizeComposed()`: `compiled.json`. */
export type CompiledResult = ComposedCompilationResult;

/** What `analyze()` returns for that result: `analyzed.json`. */
export type AnalyzedResult = ComposedAnalyzedCompilationResult;
