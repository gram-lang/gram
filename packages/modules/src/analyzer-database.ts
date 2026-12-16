import type { IngredientData } from "@gram-lang/analyzer";
import type { ComposeResult } from "./compose";

/**
 * The database the analyzer sees: `db` itself when no stocked import added a
 * synthetic entry, else `{ ...syntheticIngredients, ...db }`. Shared by
 * `compileComposedGraph` and `compileComposedGraph2`, kept out of the
 * package's exports.
 */
export function analyzerDatabase(
	composed: Pick<ComposeResult, "syntheticIngredients">,
	db: Record<string, IngredientData>,
): Record<string, IngredientData> {
	return Object.keys(composed.syntheticIngredients).length === 0
		? db
		: { ...composed.syntheticIngredients, ...db };
}
