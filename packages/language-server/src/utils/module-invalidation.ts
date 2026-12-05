import {
	buildReverseDependencyIndex,
	transitiveDependents,
	type ModuleGraph,
	type ReverseDependencyIndex,
} from "@gram-lang/modules";

/**
 * Builds the reverse-dependency index purely from the graphs of currently
 * open documents (module-imports RFC §F.1) — simpler than `gram watch`'s
 * own version (`packages/cli/src/core/watch-graph.ts`), which has to scan a
 * whole directory of files since it has no "already open" set to lean on.
 * Here, every edge that could possibly matter is already sitting in some
 * open document's own graph: an open document's `ModuleGraph` carries a
 * full `ModuleRecord` (including *its* own `imports`) for every file in its
 * transitive closure, open or not.
 */
export function buildOpenReverseIndex(
	graphs: ReadonlyMap<string, ModuleGraph>,
): ReverseDependencyIndex {
	const edges: { from: string; to: string }[] = [];
	for (const graph of graphs.values()) {
		for (const [uri, record] of graph.modules) {
			for (const imp of record.imports) {
				edges.push({ from: uri, to: imp.uri });
			}
		}
	}
	return buildReverseDependencyIndex(edges);
}

/**
 * The graphs of the open documents, by document, with their reverse index
 * built once and kept until one of them changes. Every keystroke asks which
 * open documents import the one edited, but the edges only change when a
 * refresh puts in a new graph or a document closes: rebuilding the index on
 * each keystroke (and once per file of a batch of watched-file changes) did
 * the same work over and over.
 */
export class OpenGraphs extends Map<string, ModuleGraph> {
	#index: ReverseDependencyIndex | undefined;

	override set(uri: string, graph: ModuleGraph): this {
		this.#index = undefined;
		return super.set(uri, graph);
	}

	override delete(uri: string): boolean {
		this.#index = undefined;
		return super.delete(uri);
	}

	override clear(): void {
		this.#index = undefined;
		super.clear();
	}

	/** The reverse index of the graphs as they are now (a loaded graph is never changed). */
	reverseIndex(): ReverseDependencyIndex {
		this.#index ??= buildOpenReverseIndex(this);
		return this.#index;
	}
}

/** The reverse index of `graphs`: kept by {@link OpenGraphs}, built for any other map. */
function reverseIndexOf(
	graphs: ReadonlyMap<string, ModuleGraph>,
): ReverseDependencyIndex {
	return graphs instanceof OpenGraphs
		? graphs.reverseIndex()
		: buildOpenReverseIndex(graphs);
}

/**
 * What a change to `changedUri` makes stale, from one reverse index:
 *
 * - `staleMeasurements`: every module whose cached yield measurement
 *   (`moduleMeasureCache`) must go. A cached entry is the analysis of the
 *   module's *composed* AST, its own imports spliced in, so with
 *   `A -> B -> C` an edit to `C` makes the entry of `B` as wrong as the
 *   entry of `C`, and `A` would keep composing the old `B` (and so the old
 *   `C`) for as long as `B` stays closed. `changedUri` itself and all of its
 *   transitive dependents, open or not.
 * - `openImporters`: every currently *open* document that transitively
 *   depends on `changedUri`, the set that needs a fresh `refresh()`. This is
 *   the invalidation the RFC's own example calls for: editing `C` (even
 *   unsaved) must refresh `A`'s diagnostics through `B`, not just `B`'s own.
 *   A dependent that isn't itself an open document (e.g. a base nobody has
 *   opened as its own tab) is filtered out: there's no live editor state to
 *   refresh for it.
 */
export function moduleInvalidation(
	graphs: ReadonlyMap<string, ModuleGraph>,
	openUris: Iterable<string>,
	changedUri: string,
): { staleMeasurements: string[]; openImporters: string[] } {
	const dependents = [
		...transitiveDependents(reverseIndexOf(graphs), changedUri),
	];
	const open = new Set(openUris);
	return {
		staleMeasurements: [changedUri, ...dependents],
		openImporters: dependents.filter((uri) => open.has(uri)),
	};
}

/** The `openImporters` half of {@link moduleInvalidation}. */
export function affectedOpenImporters(
	graphs: ReadonlyMap<string, ModuleGraph>,
	openUris: Iterable<string>,
	changedUri: string,
): string[] {
	return moduleInvalidation(graphs, openUris, changedUri).openImporters;
}
