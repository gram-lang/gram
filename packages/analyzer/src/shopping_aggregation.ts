import type {
	AnalyzedShoppingEntry,
	AnalyzedShoppingListItem,
	IngredientData,
} from "./types";
import { combinedMethod } from "./combined_method";
import { resolveCanonicalId } from "./ingredient_db";
import { roundQuantity, slugify } from "@gram-lang/kitchen";
import { usageIdsOfItem } from "./usage_id";

function isStandardItem(
	item: AnalyzedShoppingEntry,
): item is AnalyzedShoppingListItem {
	return (
		!!item &&
		item.type !== "composite" &&
		item.type !== "alternative" &&
		// @remove-in: 2.0.0 [renderer-alternative-group-type]
		item.type !== "group"
	);
}

/**
 * Decides the display name for an ingredient once it's been resolved to a
 * canonical id. The database's `name` is only a same-word enrichment (e.g.
 * "flour" -> "Wheat Flour") when the recipe already used the canonical word
 * itself. When resolution went through an alias (e.g. "farine" -> "flour"),
 * the database's `name` is a *different* word — possibly a different
 * language entirely — so the recipe's own wording always wins instead.
 */
function resolveDisplayName(
	rawNameOrId: string,
	ownName: string | undefined,
	canonicalId: string,
	canonicalName: string | undefined,
): string | undefined {
	const isDirectMatch = slugify(rawNameOrId) === canonicalId;
	if (isDirectMatch && canonicalName) return canonicalName;
	return ownName ?? canonicalName;
}

/**
 * The bounds of a line merged by mass, when an entry it merges is a range
 * (`range`, next to its middle in `qty`): a mass is proportional to the
 * amount it weighs, so each bound weighs `normalizedMass` times the bound
 * over the middle. `undefined` when no entry is a range.
 */
function massRange(
	items: AnalyzedShoppingListItem[],
): { min: number; max: number } | undefined {
	if (!items.some((i) => i.range)) return undefined;
	let min = 0;
	let max = 0;
	for (const item of items) {
		const mass = item.normalizedMass ?? 0;
		const middle = typeof item.qty === "number" ? item.qty : 0;
		if (item.range && middle > 0) {
			min += (mass * item.range.min) / middle;
			max += (mass * item.range.max) / middle;
		} else {
			min += mass;
			max += mass;
		}
	}
	return { min: roundQuantity(min), max: roundQuantity(max) };
}

/**
 * Re-groups the shopping list produced by `@gram-lang/kitchen` (which groups purely by
 * raw id + unit, with no knowledge of the ingredient database) by CANONICAL id,
 * merging aliased ingredients (e.g. "beurre"/"butter") and cross-unit entries
 * (e.g. "100g" + "1 cup") into a single line whenever every contributing entry
 * already has a resolved `normalizedMass` (in grams).
 *
 * When a group can't be fully resolved to a mass (e.g. one entry has no density/
 * unit_weight available), the entries are left separate but renamed to the
 * canonical id/name and flagged `multiUnit: true`, so renderers can still group
 * them visually. Composite and alternative entries pass through untouched —
 * their own MAX/SUM and first-choice resolution rules are handled upstream by
 * `@gram-lang/kitchen`.
 */
export function aggregateShoppingList(
	shoppingList: AnalyzedShoppingEntry[],
	database: Record<string, IngredientData>,
): AnalyzedShoppingEntry[] {
	const passthrough: AnalyzedShoppingEntry[] = [];
	const standard: AnalyzedShoppingListItem[] = [];

	shoppingList.forEach((item) => {
		if (isStandardItem(item)) standard.push(item);
		else passthrough.push(item);
	});

	const order: string[] = [];
	const groups = new Map<string, AnalyzedShoppingListItem[]>();
	standard.forEach((item) => {
		// Trust the compiler-assigned id first when it's already a real
		// database key — needed for a stocked import's synthetic leaf, whose
		// shopping-list `name` is a display override (the module's own title,
		// e.g. "Pâte sablée amande") that doesn't slugify back to `id`
		// ("pate", the local binding name the registry/synthetic-ingredient
		// entry is actually keyed by). Equivalent to the name-based lookup for
		// every ordinary ingredient, where `slugify(name) === id` always holds
		// by construction.
		const canonicalId = database[item.id]
			? item.id
			: resolveCanonicalId(item.name ?? item.id, database);
		if (!groups.has(canonicalId)) {
			groups.set(canonicalId, []);
			order.push(canonicalId);
		}
		groups.get(canonicalId)!.push(item);
	});

	const result: AnalyzedShoppingEntry[] = [];
	order.forEach((canonicalId) => {
		const items = groups.get(canonicalId)!;
		const canonicalName = database[canonicalId]?.name;

		if (items.length === 1) {
			const only = items[0]!;
			only.name = resolveDisplayName(
				only.name ?? only.id,
				only.name,
				canonicalId,
				canonicalName,
			);
			only.id = canonicalId;
			result.push(only);
			return;
		}

		const allHaveMass = items.every(
			(i) => typeof i.normalizedMass === "number",
		);
		if (allHaveMass) {
			const totalMass = items.reduce((sum, i) => sum + i.normalizedMass!, 0);
			const totalPurchasing = items.reduce(
				(sum, i) => sum + (i.purchasingMass ?? i.normalizedMass!),
				0,
			);

			const merged: AnalyzedShoppingListItem = {
				id: canonicalId,
				name: resolveDisplayName(
					items[0]!.name ?? items[0]!.id,
					items[0]!.name,
					canonicalId,
					canonicalName,
				),
				qty: roundQuantity(totalMass),
				unit: "g",
				normalizedMass: roundQuantity(totalMass),
				isEstimate: items.some((i) => i.isEstimate),
				// Every entry has a mass, so each was weighed: the merge reports
				// their method as any other entry adding up mentions does.
				conversionMethod: combinedMethod(
					items.map((i) => i.conversionMethod),
					items.some((i) => i.isEstimate),
				),
			};
			if (Math.abs(totalPurchasing - totalMass) > 0.001) {
				merged.purchasingMass = roundQuantity(totalPurchasing);
			}
			const range = massRange(items);
			if (range) merged.range = range;
			if (items.every((i) => i.fixed)) merged.fixed = true;
			if (items.some((i) => i.relative)) merged.relative = true;

			// ShoppingListItem only ever carries `usageIds` (plural, set by
			// kitchen's generateShoppingList); the singular `usageId` is
			// Usage's own field, never present here.
			const usageIds = items.flatMap((i) => usageIdsOfItem(i) ?? []);
			if (usageIds.length > 0) {
				merged._usageIds = [...usageIds]; // @remove-in: 2.0.0 [json-internal-usage-ids]
				merged.usageIds = usageIds;
			}

			const modifierUnion = new Set<string>();
			items.forEach((i) => {
				(i.modifiers ?? []).forEach((m) => {
					modifierUnion.add(m);
				});
			});
			// "optional" is an intersection, not a union, like `fixed` above: a
			// merged line is only optional if every contributing entry is —
			// otherwise a required 100g merged with an optional 10g garnish
			// would incorrectly mark the whole 110g line as skippable.
			const modifiers = [...modifierUnion].filter(
				(m) =>
					m !== "optional" ||
					items.every((i) => (i.modifiers ?? []).includes("optional")),
			);
			if (modifiers.length > 0) merged.modifiers = modifiers;

			const variableEntries = items.flatMap((i) => i.variable_entries ?? []);
			if (variableEntries.length > 0) merged.variable_entries = variableEntries;

			result.push(merged);
		} else {
			items.forEach((i) => {
				i.name = resolveDisplayName(
					i.name ?? i.id,
					i.name,
					canonicalId,
					canonicalName,
				);
				i.id = canonicalId;
				i.multiUnit = true;
				result.push(i);
			});
		}
	});

	return [...result, ...passthrough];
}
