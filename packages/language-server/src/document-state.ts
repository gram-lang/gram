import { getAST, GramParseError, type RecipeAST } from "@gram-lang/parser";
import {
	applyScale,
	compile,
	resolveScaleFactor,
	type CompilationResult,
} from "@gram-lang/kitchen";
import {
	analyze,
	convertUnit,
	parseDensityOverrides,
	resolveIngredientDensity,
	type AnalyzedCompilationResult,
	type IngredientData,
} from "@gram-lang/analyzer";
import {
	DEFAULT_RECIPE_SETTINGS,
	type RecipeSettings,
	recipeSettingsToAnalyzerOptions,
} from "@gram-lang/renderer";
import {
	compileComposedGraph,
	resolveRecipeLanguage,
	type ModuleGraph,
} from "@gram-lang/modules";
import type { CompileSession } from "./session";
import { buildLineIndex } from "./utils/position";

/**
 * The document's already-loaded `@use` graph, handed in by the caller —
 * `parseDocument` itself stays synchronous (module-imports RFC §F.1:
 * `loadModuleGraph` is async and lives in `server.ts`/`getFreshState`'s
 * graph cache; everything downstream of a materialized graph, including
 * this function, is synchronous). `cache` is the session-wide
 * yield-measurement cache (same role as the CLI's `opts.moduleCache`,
 * `packages/cli/src/core/pipeline.ts:59`) — reused across documents so a
 * base imported by several open files isn't re-measured on every keystroke
 * of each importer. `recipeLanguageFallback` is the `language:` of the
 * project's `.gram/config.yaml`: the recipe language when the entry's
 * frontmatter has none (never the editor's locale, which is the reader's).
 */
export interface ModuleContext {
	graph: ModuleGraph;
	cache?: Map<string, AnalyzedCompilationResult>;
	recipeLanguageFallback?: string;
}

export interface DocumentState {
	text: string;
	/**
	 * The source TextDocument's version at the time this state was computed
	 * (undefined when parsed outside the LSP document-sync protocol, e.g. in
	 * tests). refresh() is debounced, so a cached state can lag behind the
	 * live document; edit-producing features
	 * (formatting, rename, code actions) must compare this against the live
	 * document's version and re-parse synchronously on mismatch rather than
	 * computing a TextEdit against stale text/offsets.
	 */
	version: number | undefined;
	lineStarts: number[];
	ast: RecipeAST | null;
	/**
	 * The AST `compilation` was compiled from: `ast` with its `@use` imports
	 * spliced in. What the AST inspector shows; never what document symbols,
	 * folding or semantic tokens read (they stay on this file's own `ast`).
	 */
	composedAst?: RecipeAST | null;
	parseError: string | null;
	/** Character offset of `parseError` into `text`, when known. */
	parseErrorOffset: number | null;
	/** Error message from compile() or analyze() when AST parsing succeeded but compilation failed. */
	compileError?: string | null;
	compilation: AnalyzedCompilationResult | CompilationResult | null;
	/**
	 * Why the session's scale could not be applied (an ingredient the recipe
	 * does not have, a unit that does not convert). Not blocking, as in the
	 * playground: `compilation` is then the recipe at its written size.
	 */
	scaleError?: string | null;
	/**
	 * The recipe language `compilation` was read with: the frontmatter's
	 * `language:`, else the project's (with a module graph only), else none.
	 */
	recipeLanguage?: string;
	/**
	 * The graph `compilation` was composed against, when this document has
	 * (or transitively depends on) `@use` imports — carries every dependency's
	 * own source, so `provideDiagnostics` can resolve a cross-file warning's
	 * `loc.uri` into a real position in *that* file for `relatedInformation`,
	 * without this document needing to re-read/re-parse it itself.
	 */
	moduleGraph?: ModuleGraph;
}

/**
 * `compiled` at the session's scale, as the playground scales it: a factor, or
 * the factor that gives the target quantity of one ingredient (converting
 * between mass and volume when a density is known, with the units of the
 * recipe language). Throws a scale error, which `compileComposedGraph` (or
 * `parseDocument` without a graph) keeps as not blocking.
 */
function scaleOf(
	compiled: CompilationResult,
	request: NonNullable<CompileSession["scale"]>,
	db: Record<string, IngredientData>,
	recipeLanguageFallback: string | undefined,
): CompilationResult {
	const density =
		request.type === "target"
			? resolveIngredientDensity(
					request.id,
					db,
					parseDensityOverrides(compiled.meta),
				)?.density
			: undefined;
	const resolution = resolveScaleFactor(compiled, request, (value, from, to) =>
		convertUnit(
			value,
			from,
			to,
			density,
			resolveRecipeLanguage(compiled.meta, recipeLanguageFallback),
		),
	);
	return applyScale(compiled, resolution.factor);
}

/**
 * The AST the graph already parsed for its entry, when it was read from this
 * very text: `loadModuleGraph` parses the entry's open buffer, so parsing it
 * again would only double the cost of a refresh (the parse is most of it).
 * Undefined when the graph read another text (a state rebuilt after the
 * buffer moved on) or holds no entry (it does not parse): then the caller
 * parses `text` itself. Nothing downstream mutates an AST (composition clones
 * what it renames), so the graph's and the state's can be the same object.
 */
function entryAstOf(
	graph: ModuleGraph | undefined,
	text: string,
): RecipeAST | undefined {
	const entry = graph?.modules.get(graph.entry);
	return entry && entry.source === text ? entry.ast : undefined;
}

export function parseDocument(
	text: string,
	db?: Record<string, IngredientData>,
	version?: number,
	moduleCtx?: ModuleContext,
	/** What the analyzer computes (`gram.bakersMath`, ...). Default: everything, as the engine. */
	recipe: RecipeSettings = DEFAULT_RECIPE_SETTINGS,
	/**
	 * What the cook chose for this sitting (scale, stock, baker's reference).
	 * Only the views are compiled with it: diagnostics, hover and inlay hints
	 * read the source as written, so the server parses without it for them.
	 */
	session?: CompileSession,
): DocumentState {
	const lineStarts = buildLineIndex(text);
	try {
		const ast = entryAstOf(moduleCtx?.graph, text) ?? getAST(text);
		let compilation: AnalyzedCompilationResult | CompilationResult | null =
			null;
		let compileError: string | null = null;
		let composedAst: RecipeAST | null = null;
		let scaleError: string | null = null;
		let recipeLanguage: string | undefined;
		const request = session?.scale;
		const fallback = moduleCtx?.recipeLanguageFallback;
		const scale = request
			? (
					compiled: CompilationResult,
					scaleDb: Record<string, IngredientData>,
				) => scaleOf(compiled, request, scaleDb, fallback)
			: undefined;
		// What the analyzer computes; none without a database, as before.
		const analyzer = db
			? {
					...recipeSettingsToAnalyzerOptions(recipe),
					...(session?.bakersReference && {
						bakersReference: session.bakersReference,
					}),
				}
			: null;
		try {
			// `state.ast` (above) always stays this document's own single-file
			// parse — document symbols, folding, semantic tokens, and
			// within-file go-to-definition must never see an imported
			// module's sections as if they were written in this file. Only
			// `compilation` is derived from the composed (spliced) AST, by the
			// pipeline every surface shares (`compileComposedGraph`): the recipe
			// language, the scale, the order of the database.
			if (moduleCtx) {
				const result = compileComposedGraph(moduleCtx.graph, {
					db: db ?? {},
					recipeLanguageFallback: fallback,
					cache: moduleCtx.cache,
					...(session?.stock && { stock: new Set(session.stock) }),
					...(scale && { scale }),
					analyzer,
				});
				composedAst = result.composed.ast;
				recipeLanguage = result.recipeLanguage;
				scaleError = result.scaleError ?? null;
				compilation = result.analyzed?.result ?? result.compiled;
			} else {
				// No graph (an untitled buffer, a graph that failed to load):
				// nothing to compose, and no project to fall back on. Composing
				// a stand-in graph would turn this file's `@use` lines into
				// MODULE_NOT_FOUND warnings it does not have today.
				composedAst = ast;
				recipeLanguage = resolveRecipeLanguage(ast.meta);
				let compiled = compile(ast);
				if (scale) {
					try {
						compiled = scale(compiled, db ?? {});
					} catch (e) {
						scaleError = String(e instanceof Error ? e.message : e);
					}
				}
				compilation = analyzer
					? analyze(compiled, db ?? {}, {
							...analyzer,
							...(recipeLanguage !== undefined && { lang: recipeLanguage }),
						}).result
					: compiled;
			}
		} catch (e) {
			// compilation failures don't invalidate the AST, but are captured for webview notifications
			compileError = String(e instanceof Error ? e.message : e);
		}
		return {
			text,
			version,
			lineStarts,
			ast,
			parseError: null,
			parseErrorOffset: null,
			composedAst,
			compileError,
			compilation,
			scaleError,
			...(recipeLanguage !== undefined && { recipeLanguage }),
			moduleGraph: moduleCtx?.graph,
		};
	} catch (e) {
		return {
			text,
			version,
			lineStarts,
			ast: null,
			parseError: String(e instanceof Error ? e.message : e),
			parseErrorOffset: e instanceof GramParseError ? e.offset : null,
			compileError: null,
			compilation: null,
		};
	}
}
