import type { Meta } from "@gram-lang/parser";
import {
	compile,
	type CompilationResult,
	type CompilerOptions,
} from "@gram-lang/kitchen";
import {
	analyze,
	type AnalysisResult,
	type AnalyzerOptions,
	type IngredientData,
} from "@gram-lang/analyzer";
import type { ModuleGraph } from "./host";
import {
	composeRecipe,
	finalizeComposed,
	type ComposeOptions,
	type ComposeResult,
} from "./compose";
import type { ComposedCompilationResult } from "./types";

export interface CompileComposedGraphOptions {
	/** The ingredient database. Default: none (`{}`). */
	db?: Record<string, IngredientData>;
	/**
	 * The recipe language to use when the entry's frontmatter has no
	 * `language:`: the project's `.gram/config.yaml` setting. Never the
	 * interface language of the surface: that is the reader's, not the
	 * recipe's.
	 */
	recipeLanguageFallback?: string;
	/** Yield measurements of imported modules, by URI (see `ComposeOptions.cache`). */
	cache?: ComposeOptions["cache"];
	/** Resolved URIs of the imports the cook has on hand (see `ComposeOptions.stock`). */
	stock?: Set<string>;
	/** Passed to `compile()` as is (the CLI's `--scale` factor). */
	compile?: CompilerOptions;
	/**
	 * What the analyzer computes. Absent or `null`: no analysis. The recipe
	 * language is resolved here, never taken from these options.
	 */
	analyzer?: Omit<AnalyzerOptions, "lang"> | null;
	/**
	 * Runs between `compile()` and `finalizeComposed()`, with the database
	 * the analyzer will see (stocked imports' synthetic entries included):
	 * scaling to a target quantity needs the compiled recipe to find its
	 * factor. A throw is kept as `scaleError`, and the recipe stays unscaled.
	 */
	scale?: (
		compiled: CompilationResult,
		db: Record<string, IngredientData>,
	) => CompilationResult;
}

export interface CompiledComposedGraph {
	/** What `composeRecipe` produced: the composed AST, its modules and synthetic ingredients. */
	composed: ComposeResult;
	/** The compiled, scaled and finalized recipe, before analysis. */
	compiled: ComposedCompilationResult;
	/** The analysis of `compiled`, or `null` when no analysis was asked for. */
	analyzed: AnalysisResult | null;
	/** The subset of `stock` that matched a `@use` of the composition. */
	usedStock: Set<string>;
	/** The recipe language the pipeline used (frontmatter, then fallback), if any. */
	recipeLanguage?: string;
	/** The `scale` hook's error message, when it threw. */
	scaleError?: string;
}

/**
 * The recipe language: the `language:` of the frontmatter, else the
 * fallback (the project's config), else none. The same order on every
 * surface; the reader's language never takes part in it.
 */
export function resolveRecipeLanguage(
	meta: Meta | undefined,
	fallback?: string,
): string | undefined {
	const own = meta?.language;
	if (typeof own === "string" && own.trim() !== "") return own.trim();
	return fallback;
}

/**
 * The whole pipeline over a loaded module graph, in the one order every
 * surface follows: `composeRecipe` → `compile` → `scale` → `finalizeComposed`
 * → `analyze`. The database the analyzer gets is `db` itself when no stocked
 * import added a synthetic entry, else `{ ...syntheticIngredients, ...db }`:
 * a real entry always wins over a stocked binding of the same id
 * (MODULE_BINDING_SHADOWS_INGREDIENT). Errors of `compile()` and `analyze()`
 * propagate; only the `scale` hook's are kept as data.
 */
export function compileComposedGraph(
	graph: ModuleGraph,
	options: CompileComposedGraphOptions = {},
): CompiledComposedGraph {
	const db = options.db ?? {};
	const recipeLanguage = resolveRecipeLanguage(
		graph.modules.get(graph.entry)?.ast.meta,
		options.recipeLanguageFallback,
	);

	const composed = composeRecipe(graph, {
		db,
		lang: recipeLanguage,
		cache: options.cache,
		stock: options.stock,
	});
	const database =
		Object.keys(composed.syntheticIngredients).length === 0
			? db
			: { ...composed.syntheticIngredients, ...db };

	let compiled = compile(composed.ast, options.compile);
	let scaleError: string | undefined;
	if (options.scale) {
		try {
			compiled = options.scale(compiled, database);
		} catch (e) {
			scaleError = e instanceof Error ? e.message : String(e);
		}
	}
	const finalized = finalizeComposed(compiled, composed);

	const analyzed = options.analyzer
		? analyze(finalized, database, {
				...options.analyzer,
				...(recipeLanguage !== undefined && { lang: recipeLanguage }),
			})
		: null;

	return {
		composed,
		compiled: finalized,
		analyzed,
		usedStock: composed.usedStock,
		...(recipeLanguage !== undefined && { recipeLanguage }),
		...(scaleError !== undefined && { scaleError }),
	};
}
