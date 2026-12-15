/**
 * The projection of a composed recipe into format 2: kitchen's (or the
 * analyzer's) own projection, plus the module insertions (`modules`) and the
 * insertion each spliced section comes from (`sections[].module`).
 *
 * Format 1 keeps one `modules` entry per uri and one binding per import, so
 * the insertions are read from `composeRecipe`'s result, not from the
 * compiled JSON.
 */
import type {
	AnalyzedCompilationResult,
	AnalyzerOptions,
	IngredientData,
} from "@gram-lang/analyzer";
import { toAnalyzed2 } from "@gram-lang/analyzer/format2";
import type { CompilationResult } from "@gram-lang/kitchen";
import {
	type Compiled2,
	metaOf,
	type Section2,
	toCompiled2,
} from "@gram-lang/kitchen/format2";
import type { ComposeResult, ModuleInsertion } from "../compose";
import type {
	ComposedAnalyzedCompilationResult,
	ComposedCompilationResult,
} from "../types";
import type {
	ComposedAnalyzed2,
	ComposedCompiled2,
	ModuleEntry2,
} from "./types";

/** What the projection reads of `composeRecipe`'s result. */
export type ComposeTrace = Pick<
	ComposeResult,
	"insertions" | "sectionInsertions"
>;

/**
 * The insertions in order of the tree, parent first (each `importedBy` points
 * back), with their ids. The factor is the product along the chain, root
 * first: each splice scales the module's sections again.
 */
function entriesOf(insertions: readonly ModuleInsertion[]): {
	entries: ModuleEntry2[];
	ids: Map<ModuleInsertion, string>;
} {
	const entries: ModuleEntry2[] = [];
	const ids = new Map<ModuleInsertion, string>();
	const visit = (n: ModuleInsertion, parent?: string, factor = 1) => {
		const id = `m${entries.length}`;
		ids.set(n, id);
		const scale = factor * n.info.scaleFactor;
		entries.push({
			id,
			uri: n.info.uri,
			bindings: [...n.bindings],
			...(parent !== undefined ? { importedBy: parent } : {}),
			meta: metaOf(n.info.meta),
			...(scale !== 1 ? { scaleFactor: scale } : {}),
			mode: n.info.mode,
		});
		for (const child of n.children) visit(child, id, scale);
	};
	for (const n of insertions) visit(n);
	return { entries, ids };
}

/** `module` in its place among the section's keys (before `mass` and `steps`). */
function withModule(section: Section2, module: string): Section2 {
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(section)) {
		if ((key === "mass" || key === "steps") && !("module" in out))
			out.module = module;
		out[key] = value;
	}
	return out as unknown as Section2;
}

/** Adds `modules` after `meta`, and `module` on each spliced section. */
function withModules<T extends Compiled2 | ComposedAnalyzed2>(
	doc: T,
	trace: ComposeTrace,
): T & { modules?: ModuleEntry2[] } {
	// A recipe without `@use` comes out as kitchen's (RFC 2.1).
	if (trace.insertions.length === 0) return doc;
	if (trace.sectionInsertions.length !== doc.sections.length)
		throw new Error(
			`@gram-lang/modules: internal error — ${doc.sections.length} sections, ${trace.sectionInsertions.length} origins`,
		);
	const { entries, ids } = entriesOf(trace.insertions);
	const sections = doc.sections.map((section, i) => {
		const n = trace.sectionInsertions[i];
		const id = n && ids.get(n);
		return id ? withModule(section, id) : section;
	});
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(doc)) {
		out[key] = key === "sections" ? sections : value;
		if (key === "meta") out.modules = entries;
	}
	return out as unknown as T & { modules: ModuleEntry2[] };
}

/**
 * `ComposedCompiled2` from the composed, compiled recipe
 * (`finalizeComposed`'s result) and the `composeRecipe` result it came from.
 */
export function toComposedCompiled2(
	result: ComposedCompilationResult | CompilationResult,
	trace: ComposeTrace,
): ComposedCompiled2 {
	return withModules(toCompiled2(result), trace);
}

/**
 * `ComposedAnalyzed2` from the analysis of a composed recipe, the database
 * the analyzer ran with (stocked imports' synthetic entries included) and the
 * `composeRecipe` result it came from. `options.lang` is the `lang` the
 * analyzer ran with (`toAnalyzed2`): the pipeline's `recipeLanguage`.
 */
export function toComposedAnalyzed2(
	result: ComposedAnalyzedCompilationResult | AnalyzedCompilationResult,
	database: Record<string, IngredientData>,
	trace: ComposeTrace,
	options?: Pick<AnalyzerOptions, "lang">,
): ComposedAnalyzed2 {
	return withModules(
		toAnalyzed2(result as AnalyzedCompilationResult, database, options),
		trace,
	);
}
