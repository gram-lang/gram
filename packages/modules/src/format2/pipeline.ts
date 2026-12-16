import type { ModuleGraph } from "../host";
import { analyzerDatabase } from "../analyzer-database";
import {
	type CompileComposedGraphOptions,
	compileComposedGraph,
} from "../pipeline";
import { toComposedAnalyzed2, toComposedCompiled2 } from "./project";
import type { ComposedAnalyzed2, ComposedCompiled2 } from "./types";

export interface CompiledComposedGraph2 {
	/** The compiled, scaled and finalized recipe, in format 2. */
	compiled: ComposedCompiled2;
	/** Its analysis in format 2, or `null` when no analysis was asked for. */
	analyzed: ComposedAnalyzed2 | null;
	/** The subset of `stock` that matched a `@use` of the composition. */
	usedStock: Set<string>;
	/** The recipe language the pipeline used (frontmatter, then fallback), if any. */
	recipeLanguage?: string;
	/** The `scale` hook's error message, when it threw. */
	scaleError?: string;
}

/**
 * `compileComposedGraph()` with its results in format 2: the same pipeline
 * and options, then the projections, which read the module insertions from
 * `composeRecipe`'s result. Experimental until 2.0. A recipe without `@use`
 * comes out as `compile2()` (or `toAnalyzed2()`) gives it.
 *
 * @experimental
 */
export function compileComposedGraph2(
	graph: ModuleGraph,
	options: CompileComposedGraphOptions = {},
): CompiledComposedGraph2 {
	const {
		composed,
		compiled,
		analyzed,
		usedStock,
		recipeLanguage,
		scaleError,
	} = compileComposedGraph(graph, options);
	return {
		compiled: toComposedCompiled2(compiled, composed),
		analyzed: analyzed
			? toComposedAnalyzed2(
					analyzed.result,
					analyzerDatabase(composed, options.db ?? {}),
					composed,
					recipeLanguage !== undefined ? { lang: recipeLanguage } : undefined,
				)
			: null,
		usedStock,
		...(recipeLanguage !== undefined && { recipeLanguage }),
		...(scaleError !== undefined && { scaleError }),
	};
}
