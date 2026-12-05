import type { IngredientData } from "@gram-lang/analyzer";
import type { ModuleGraph } from "@gram-lang/modules";
import type { RecipeSettings } from "@gram-lang/renderer";
import {
	parseDocument,
	type DocumentState,
	type ModuleContext,
} from "../document-state";
import type { CompileSession } from "../session";

/** What a refresh of one document compiles with, besides its text. */
export interface RefreshInputs {
	db: Record<string, IngredientData>;
	/** What the analyzer computes (`gram.bakersMath`, ...). */
	recipe: RecipeSettings;
	/** The compile part of the cook's session, if any (`compileSessionOf`). */
	session?: CompileSession;
	/** The module context of the document for a loaded graph (none without one). */
	moduleContextOf: (
		graph: ModuleGraph | undefined,
	) => ModuleContext | undefined;
}

export interface RefreshResult {
	graph: ModuleGraph | undefined;
	/** The source as written: diagnostics, hover, inlay hints, the views without a session. */
	state: DocumentState;
	/** The views' own compilation, when the session changes what is compiled. */
	viewState: DocumentState | undefined;
}

/**
 * The views' compilation of `text` against an already loaded `graph`: only
 * when the session's scale, stock or baker's reference change what is
 * compiled; otherwise the views read the state as written.
 */
export function computeViewState(
	text: string,
	version: number | undefined,
	graph: ModuleGraph | undefined,
	inputs: RefreshInputs,
): DocumentState | undefined {
	if (!inputs.session) return undefined;
	return parseDocument(
		text,
		inputs.db,
		version,
		inputs.moduleContextOf(graph),
		inputs.recipe,
		inputs.session,
	);
}

/**
 * Everything a refresh computes, with no connection: the module graph, the
 * state as written and the views' state. `null` when `isLatest` says a newer
 * refresh started while the graph loaded: its result is stale. Everything
 * after the graph is synchronous, so that one check is enough. `inputs` is
 * read once the graph is loaded, so a database, settings or session that
 * changed meanwhile are the ones compiled with.
 */
export async function computeRefresh(
	text: string,
	version: number | undefined,
	loadGraph: () => Promise<ModuleGraph | undefined>,
	isLatest: () => boolean,
	inputsOf: () => RefreshInputs,
): Promise<RefreshResult | null> {
	const graph = await loadGraph();
	if (!isLatest()) return null;
	const inputs = inputsOf();
	const state = parseDocument(
		text,
		inputs.db,
		version,
		inputs.moduleContextOf(graph),
		inputs.recipe,
	);
	return {
		graph,
		state,
		viewState: computeViewState(text, version, graph, inputs),
	};
}
