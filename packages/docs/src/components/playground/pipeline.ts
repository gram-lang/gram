import type {
	AnalyzedCompilationResult,
	AnalyzerOptions,
	IngredientData,
} from "@gram-lang/analyzer";
import type { CompilerOptions } from "@gram-lang/kitchen";
import {
	type ComposeResult,
	compileComposedGraph,
	type ModuleGraph,
	resolveRecipeLanguage,
} from "@gram-lang/modules";
import { type ScaleRequest, scaleRecipe } from "./scaling";

export interface PlaygroundPipelineOptions {
	/** The ingredient database of the studio. */
	db: Record<string, IngredientData>;
	/** Resolved URIs of the imports the cook has flagged as on hand. */
	stock: Set<string>;
	/** Passed to `compile()` as is: the studio's options, at scale 1. */
	compile: CompilerOptions;
	/** What the analyzer computes. The recipe language is never one of them. */
	analyzer: Omit<AnalyzerOptions, "lang">;
	/** The scale the cook asked for: a percentage, or an ingredient at a quantity. */
	scale: ScaleRequest;
}

export interface PlaygroundPipelineResult {
	/** The compiled, scaled, finalized and analyzed recipe. */
	result: AnalyzedCompilationResult;
	/** The composed AST, for the views that read the source. */
	composedAst: ComposeResult["ast"];
	/** The recipe language: the `language:` of the frontmatter, if any. */
	recipeLanguage?: string;
	/** Why the scale could not be applied (the recipe then stays at scale 1). */
	scaleError?: string;
	/** The percentage a target resolved to, "110", for the whole-recipe field. */
	factorString?: string;
}

/**
 * The playground's preview pipeline, the one every surface follows
 * (`compileComposedGraph`): compose, compile, scale, finalize, analyze. The
 * recipe language comes from the entry's frontmatter alone: the playground
 * has no project config, and its interface language is the reader's, never
 * the recipe's.
 */
export function runPlaygroundPipeline(
	graph: ModuleGraph,
	options: PlaygroundPipelineOptions,
): PlaygroundPipelineResult {
	const recipeLanguage = resolveRecipeLanguage(
		graph.modules.get(graph.entry)?.ast.meta,
	);
	let factorString: string | undefined;
	const run = compileComposedGraph(graph, {
		db: options.db,
		stock: options.stock,
		compile: options.compile,
		analyzer: options.analyzer,
		scale: (compiled, db) => {
			const scaled = scaleRecipe(compiled, options.scale, db, recipeLanguage);
			if (scaled.error !== undefined) throw new Error(scaled.error);
			factorString = scaled.factorString;
			return scaled.result;
		},
	});
	// `analyzer` is always given, so the analysis is always there.
	const result = run.analyzed?.result as AnalyzedCompilationResult;
	return {
		result,
		composedAst: run.composed.ast,
		...(run.recipeLanguage !== undefined && {
			recipeLanguage: run.recipeLanguage,
		}),
		...(run.scaleError !== undefined && { scaleError: run.scaleError }),
		...(factorString !== undefined && { factorString }),
	};
}
