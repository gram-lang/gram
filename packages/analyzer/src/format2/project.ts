/**
 * The projection of an analyzed recipe (format 1, `AnalyzedCompilationResult`)
 * into format 2 (`Analyzed2`): kitchen's own projection of the same result,
 * to which this one only adds keys (invariant 4), never a second analysis.
 *
 * Skeleton (1.8, step 4): root, registry `canonical`, mentions (`mass`,
 * `bakers`), section masses, the analyzed shopping list, `analysis`.
 */
import {
	type AggregateMass2,
	type Count2,
	type Mass2,
	type Section2,
	type ShoppingEntry2,
	type ShoppingTrace,
	type StepContent2,
	type UnaggregatedRef2,
	shoppingEntriesOf,
	shoppingWithTrace,
	toCompiled2,
} from "@gram-lang/kitchen/format2";
import {
	type CompilationResult,
	type CompositeItem,
	type ConversionMethod,
	type ShoppingListItem,
	slugify,
} from "@gram-lang/kitchen";
import { isKnownIngredient, resolveCanonicalId } from "../ingredient_db";
import { calculateNutrition } from "../nutrition";
import { type Macros, NUTRIENTS } from "../nutrients";
import type {
	AnalyzedCompilationResult,
	AnalyzedMentionFields,
	AnalyzedSection,
	AnalyzedShoppingEntry,
	IngredientData,
	MassMetrics,
	NutritionMetrics,
} from "../types";
import { ANALYZER_VERSION } from "../version";
import type {
	Analysis2,
	Analyzed2,
	Macros2,
	Nutrition2,
	PerPortion2,
} from "./types";

type Database = Record<string, IngredientData>;

// --- Mentions --------------------------------------------------------------

const METHOD: Record<ConversionMethod, Mass2["method"]> = {
	physical: "physical",
	density: "density",
	unit_weight: "unitWeight",
	default: "default",
	explicit: "explicit",
	estimate: "estimate",
	relative: "relative",
};

/**
 * The weighed mass of a mention. Grams as `analyze()` gives them, not
 * rounded to 0.01 g here: a pinch of saffron weighs 0.004 g
 * (`060-small-quantities`), which the RFC's rounding would write as 0.
 */
function massOf(fields: AnalyzedMentionFields): Mass2 | undefined {
	const { normalizedMass: g, conversionMethod } = fields;
	if (g === undefined || conversionMethod === undefined) return undefined;
	const mass: Mass2 = { g, method: METHOD[conversionMethod] };
	if (fields.isEstimate) mass.estimate = true;
	if (fields.purchasingMass !== undefined && fields.purchasingMass !== g)
		mass.purchasing = fields.purchasingMass;
	return mass;
}

/** Adds `bakers` and `mass` to a token or an entry, after kitchen's keys. */
function weigh(
	token: { bakers?: number; mass?: Mass2 },
	fields: AnalyzedMentionFields,
): void {
	if (fields.bakersPercentage !== undefined)
		token.bakers = fields.bakersPercentage;
	const mass = massOf(fields);
	if (mass) token.mass = mass;
}

/**
 * Kitchen projects each step token to the token at the same index, and each
 * alternative's options in order: the analyzed mention is read there.
 */
function weighContent(
	content: StepContent2[],
	source: readonly unknown[],
): void {
	content.forEach((token, i) => {
		if (typeof token === "string") return;
		const mention = source[i] as AnalyzedMentionFields & {
			options?: AnalyzedMentionFields[];
		};
		if (token.kind === "ingredient") weigh(token, mention);
		else if (token.kind === "alternative" && token.target === "ingredient")
			token.options.forEach((option, j) => {
				const source = mention.options?.[j];
				if (source) weigh(option, source);
			});
	});
}

// --- Masses ----------------------------------------------------------------

/** Registry ids by name: format 1 lists the missing masses by name. */
function idsByName(result: AnalyzedCompilationResult): Map<string, string> {
	return new Map(
		Object.values(result.registry.ingredients).map((e) => [e.name, e.id]),
	);
}

/** A mass total; the missing names become registry ids, each once. */
function aggregateOf(
	metrics: MassMetrics,
	ids: Map<string, string>,
): AggregateMass2 {
	const out: AggregateMass2 = { g: metrics.totalMass };
	if (metrics.massStatus === "precise") return out;
	out.status = metrics.massStatus;
	if (metrics.massStatus === "incomplete") {
		const missing = [
			...new Set(
				metrics.missingMassIngredients.map(
					(name) => ids.get(name) ?? slugify(name),
				),
			),
		];
		if (missing.length > 0) out.missing = missing;
	}
	return out;
}

function sectionWithMass(
	section: Section2,
	source: AnalyzedSection,
	ids: Map<string, string>,
): Section2 {
	if (!source.metrics) return section;
	// Key order of the type: `mass` just before `steps`.
	const { steps, ...head } = section;
	return { ...head, mass: aggregateOf(source.metrics, ids), steps };
}

// --- Shopping list ---------------------------------------------------------

type Entry = CompilationResult["shopping_list"][number];

/** The first in recipe order: usage ids are counted as the mentions come. */
function firstOf(usageIds: readonly string[]): string | undefined {
	let first: string | undefined;
	for (const id of usageIds)
		if (first === undefined || Number(id) < Number(first)) first = id;
	return first;
}

/**
 * The analyzer's own list, projected: a declared exception to invariant 4
 * (RFC 4.6), since `analyze()` resolves formulas and merges entries
 * (aliases, plurals, units, cross-section shares). No compiled usage id is
 * lost on the way.
 *
 * What format 1 never wrote comes from kitchen's list built again from the
 * analyzed sections, mapped onto the analyzer's entries by usage id: an
 * entry keeps the `unaggregated` of its mentions still unresolved, and a
 * composite (never merged) the lines of the composite of the same parent.
 * A line's `ref` is the registry id of its first mention: the analyzer's
 * `id` is the database key, which may match no registry entry (`eggs` for
 * `oeuf` and `oeufs`).
 */
function shoppingListOf(result: AnalyzedCompilationResult): ShoppingEntry2[] {
	const source = result.shopping_list as Entry[];
	const { list: rebuilt, trace } = shoppingWithTrace(
		result as unknown as CompilationResult,
	);
	const refOf = new Map<string, string>();
	const unaggregatedOf = new Map<string, UnaggregatedRef2>();
	const linesOf = new Map<string, CompositeItem[]>();
	for (const entry of rebuilt) {
		if (entry.type === "alternative") continue;
		if (entry.type === "composite") {
			const queue = linesOf.get(entry.id) ?? [];
			queue.push(entry as CompositeItem);
			linesOf.set(entry.id, queue);
			continue;
		}
		const item = entry as ShoppingListItem;
		for (const id of item.usageIds ?? []) refOf.set(id, item.id);
		for (const ref of trace.unaggregated.get(item) ?? [])
			unaggregatedOf.set(ref.usageId, ref);
	}

	const mapped: ShoppingTrace = {
		unaggregated: new Map(),
		composites: new Map(),
	};
	for (const entry of source) {
		if (entry.type === "alternative") continue;
		if (entry.type === "composite") {
			const twin = linesOf.get(entry.id)?.shift();
			const lines = twin && trace.composites.get(twin);
			if (lines) mapped.composites.set(entry as CompositeItem, lines);
			continue;
		}
		const item = entry as ShoppingListItem;
		const refs = (item.usageIds ?? []).flatMap((id) => {
			const ref = unaggregatedOf.get(id);
			return ref ? [ref] : [];
		});
		if (refs.length > 0) mapped.unaggregated.set(item, refs);
	}

	return shoppingEntriesOf(source, mapped).map((entry, i) => {
		const from = source[i] as AnalyzedShoppingEntry;
		if (entry.kind === "alternative") {
			const options = (from as { options?: AnalyzedMentionFields[] }).options;
			entry.options.forEach((option, j) => {
				const fields = options?.[j];
				if (fields) weigh(option, fields);
			});
		} else if (entry.kind === "composite") {
			const mass = massOf(from);
			if (mass) entry.mass = mass;
		} else {
			const first = firstOf(entry.usageIds);
			const ref = first !== undefined ? refOf.get(first) : undefined;
			if (ref) entry.ref = ref;
			weigh(entry, from);
		}
		return entry;
	});
}

// --- Nutrition -------------------------------------------------------------

/** `sat_fat` → `satFat`. */
function camel(key: string): string {
	return key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

function macrosOf(macros: Macros): Macros2 {
	const out: Record<string, number> = {};
	for (const n of NUTRIENTS) {
		const value = macros[n.key];
		if (value !== undefined) out[camel(n.key)] = value;
	}
	return out as unknown as Macros2;
}

/**
 * Per portion, on the RFC's rules: a count of exactly 1 is the total. A
 * range has no single divisor (format 1 leaves `perPortion` out): each
 * bound runs `calculateNutrition` again, the same pure computation, so
 * both profiles come from the unrounded sums as a single count does.
 */
function perPortionOf(
	nutrition: NutritionMetrics,
	portions: Count2 | undefined,
	result: AnalyzedCompilationResult,
	database: Database,
): PerPortion2 | undefined {
	if (nutrition.portions !== undefined) {
		if (nutrition.portions === 1 || !nutrition.perPortion) return undefined;
		return { kind: "single", macros: macrosOf(nutrition.perPortion) };
	}
	if (portions?.kind !== "range") return undefined;
	const at = (count: number) =>
		calculateNutrition(
			result.shopping_list,
			database,
			count,
			result.metrics.massStatus,
		).perPortion;
	const smallest = at(portions.max);
	const largest = at(portions.min);
	if (!smallest || !largest) return undefined;
	return {
		kind: "range",
		smallest: macrosOf(smallest),
		largest: macrosOf(largest),
	};
}

function nutritionOf(
	nutrition: NutritionMetrics,
	declared: Count2 | undefined,
	result: AnalyzedCompilationResult,
	database: Database,
): Nutrition2 {
	// The divisor actually used: the caller's `portions` option wins over
	// the frontmatter, as in `analyze()`.
	const portions: Count2 | undefined =
		nutrition.portions !== undefined
			? { kind: "single", value: nutrition.portions }
			: declared?.kind === "range"
				? declared
				: undefined;
	const perPortion = perPortionOf(nutrition, portions, result, database);
	const basis = nutrition.basis;
	const sameBasis =
		!basis ||
		(basis.mass === result.metrics.totalMass &&
			(basis.massStatus ?? "precise") === result.metrics.massStatus);
	return {
		total: macrosOf(nutrition.total),
		...(perPortion ? { perPortion } : {}),
		...(nutrition.per100g ? { per100g: macrosOf(nutrition.per100g) } : {}),
		...(portions ? { portions } : {}),
		...(basis && !sameBasis
			? {
					basis: {
						g: basis.mass,
						...(basis.massStatus && basis.massStatus !== "precise"
							? { status: basis.massStatus }
							: {}),
					},
				}
			: {}),
		coverage: nutrition.coverage,
		...(nutrition.isEstimate ? { estimate: true as const } : {}),
	};
}

// --- Root ------------------------------------------------------------------

/**
 * Projects an analyzed recipe into format 2. Experimental until 2.0: the
 * shape follows the format 2 RFC and may still change in a 1.x minor.
 *
 * Takes the database `analyze()` ran with: format 1 never wrote the
 * ingredients.yaml id (`canonical`) nor the per-portion profiles of a range.
 */
export function toAnalyzed2(
	result: AnalyzedCompilationResult,
	database: Database,
): Analyzed2 {
	const compiled = toCompiled2(result as unknown as CompilationResult);
	const ids = idsByName(result);

	for (const [id, def] of Object.entries(compiled.registry.ingredients)) {
		if (def.intermediate || !isKnownIngredient(def.name, database)) continue;
		// Key order of the type: `canonical` after `name` and `unit`.
		const { name, unit, ...rest } = def;
		compiled.registry.ingredients[id] = {
			name,
			...(unit ? { unit } : {}),
			canonical: resolveCanonicalId(def.name, database),
			...rest,
		};
	}

	const sections = compiled.sections.map((section, i) => {
		const source = result.sections[i] as AnalyzedSection;
		section.steps.forEach((step, j) => {
			const item = source.steps[j];
			if (step.kind === "step" && item?.type !== "comment" && item)
				weighContent(step.content, item.content);
		});
		return sectionWithMass(section, source, ids);
	});

	// In kitchen's place, left out when empty as kitchen does.
	const shoppingList = shoppingListOf(result);
	if (shoppingList.length > 0) compiled.shoppingList = shoppingList;
	else delete compiled.shoppingList;

	const analysis: Analysis2 = { mass: aggregateOf(result.metrics, ids) };
	if (result.metrics.nutrition)
		analysis.nutrition = nutritionOf(
			result.metrics.nutrition,
			compiled.meta.portions,
			result,
			database,
		);

	return {
		...compiled,
		stage: "analyzed",
		generator: `@gram-lang/analyzer@${ANALYZER_VERSION}`,
		sections,
		analysis,
	};
}
