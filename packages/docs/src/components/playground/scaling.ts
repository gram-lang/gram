import {
	convertUnit,
	type IngredientData,
	parseDensityOverrides,
	resolveCanonicalId,
	resolveIngredientDensity,
} from "@gram-lang/analyzer";
import {
	applyScale,
	type CompilationResult,
	guaranteedPortions,
	readFrontmatterCount,
	resolveScaleFactor,
} from "@gram-lang/kitchen";

/** The portions of the "Portions & Scale" settings, counted in portions guaranteed. */
export interface PortionsField {
	/** The portions guaranteed now, once scaled: the low bound of a range. */
	now: number;
	/** The portions guaranteed as written: a count set gives the factor `count / base`. */
	base: number;
	/** Whether the recipe gives a range (`6-7`): the field then reads "at least". */
	range: boolean;
}

/**
 * The portions field of a compiled recipe, which carries the scaled
 * `portions` and the factor that scaled them. Read strictly, as the compiler
 * does: a range gives its low bound, the portions a target guarantees (RFC
 * format 2, 4.2.1), and a value Gram cannot read as a count (`4 parts`) gives
 * no field. `null` when the recipe declares no readable portions.
 */
export function portionsField(
	meta: Readonly<Record<string, unknown>> | undefined,
	factor: unknown,
): PortionsField | null {
	const raw = meta?.portions;
	const count =
		typeof raw === "string" || typeof raw === "number"
			? readFrontmatterCount(String(raw))
			: undefined;
	if (!count) return null;
	const now = guaranteedPortions(count);
	const scale = typeof factor === "number" && factor > 0 ? factor : 1;
	// The scaled bound is rounded to 2 decimals: so is the one found again.
	return {
		now,
		base: Math.round((now / scale) * 100) / 100,
		range: count.kind === "range",
	};
}

/** What the cook asked for: a percentage of the recipe, or an ingredient at a quantity. */
export interface ScaleRequest {
	/** The ingredient to scale by, as the options list offers it. */
	targetId: string | null;
	targetQty: number | null;
	targetUnit: string;
	/** The percentage of the whole recipe, "150". Read when there is no target. */
	factorString: string;
}

export interface ScaleOutcome {
	/** The recipe, scaled, or as it was when the scale could not be applied. */
	result: CompilationResult;
	/** The percentage a target resolved to, "110", to show in the whole-recipe field. */
	factorString?: string;
	/** Why the scale could not be applied. */
	error?: string;
}

/**
 * The id of the compiled recipe's shopping list that an ingredient of the
 * options list stands for. The list offered to the cook is the analyzed one,
 * where `farine` is `flour`; the scale reads the compiled one, where the
 * recipe's own word is the id. The ingredient is found again by the database
 * key both come from. When several lines of the recipe are the same ingredient
 * there is no one line to scale by: the id is left as it is, and the scale
 * says so.
 */
export function compiledTargetId(
	chosen: string,
	shoppingList: readonly { id: string }[],
	database: Record<string, IngredientData>,
): string {
	if (shoppingList.some((item) => item.id === chosen)) return chosen;
	const matches = new Set(
		shoppingList
			.filter((item) => resolveCanonicalId(item.id, database) === chosen)
			.map((item) => item.id),
	);
	const [only] = matches;
	return matches.size === 1 && only !== undefined ? only : chosen;
}

/**
 * Scales the compiled recipe: by an ingredient at a quantity when there is a
 * target, else by a percentage of the whole. Never throws: a scale that cannot
 * be applied comes back as `error`, with the recipe unscaled. The target's
 * unit is read in the recipe's language (its frontmatter's), never in the
 * interface's.
 */
export function scaleRecipe(
	result: CompilationResult,
	request: ScaleRequest,
	database: Record<string, IngredientData>,
	recipeLanguage?: string,
): ScaleOutcome {
	try {
		if (request.targetId && request.targetQty !== null) {
			// Same-family units (g<->kg, ml<->l...) always convert; crossing
			// mass<->volume (e.g. targeting "water=150g" in a recipe written in
			// ml) also works whenever a density is available, from the recipe's
			// own `densities:` frontmatter or the loaded ingredient database.
			const id = compiledTargetId(
				request.targetId,
				result.shopping_list ?? [],
				database,
			);
			const overrides = parseDensityOverrides(result.meta);
			const density = resolveIngredientDensity(
				id,
				database,
				overrides,
			)?.density;
			const resolution = resolveScaleFactor(
				result,
				{
					type: "target",
					id,
					qty: request.targetQty,
					unit: request.targetUnit || null,
				},
				(value, from, to) =>
					convertUnit(value, from, to, density, recipeLanguage),
			);
			return {
				result: applyScale(result, resolution.factor),
				factorString: (resolution.factor * 100).toFixed(2).replace(/\.00$/, ""),
			};
		}
		const factor = Number.parseFloat(request.factorString) / 100;
		if (!Number.isNaN(factor) && factor > 0 && factor !== 1) {
			const resolution = resolveScaleFactor(result, {
				type: "factor",
				value: factor,
			});
			return { result: applyScale(result, resolution.factor) };
		}
		return { result };
	} catch (e) {
		return { result, error: e instanceof Error ? e.message : String(e) };
	}
}
