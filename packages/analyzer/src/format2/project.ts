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
	inMentionOrder,
	keepMentionFractions,
	type Mass2,
	type Section2,
	type ShoppingEntry2,
	type ShoppingTrace,
	type StepContent2,
	type UnaggregatedRef2,
	shoppingEntriesOf,
	shoppingWithTrace,
	toCompiled2,
	type Warning2,
} from "@gram-lang/kitchen/format2";
import {
	type CompilationResult,
	type CompositeItem,
	type ConversionMethod,
	type QuantityHolder,
	type ShoppingListItem,
	slugify,
	termsOfUsage,
	WarningCode,
	warningTemplates,
} from "@gram-lang/kitchen";
import { roundQuantity } from "@gram-lang/i18n/units";
import { isKnownIngredient, resolveCanonicalId } from "../ingredient_db";
import { methodOfTerms } from "../combined_method";
import {
	massOf as massOfTerms,
	parseDensityOverrides,
} from "../mass_standardization";
import { calculateNutrition } from "../nutrition";
import { type Macros, NUTRIENTS } from "../nutrients";
import type {
	AnalyzedCompilationResult,
	AnalyzedMentionFields,
	AnalyzedSection,
	AnalyzedShoppingEntry,
	AnalyzerOptions,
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

/**
 * How a quantity became grams (RFC 7.6.4). Format 1's `relative` is a mass
 * already in grams (`analyze()` writes the resolved formula in `g`): the
 * formula says the rest. Its `estimate` is a sum of terms weighed in several
 * ways, one of them an estimate: `mixed`. A sum weighed in several ways with
 * no estimate reads `physical` or `explicit` in format 1, as a single method
 * would: `methodOf` weighs its terms again to tell them apart.
 */
const METHOD: Record<ConversionMethod, Mass2["method"]> = {
	physical: "physical",
	density: "density",
	unit_weight: "unitWeight",
	default: "default",
	explicit: "explicit",
	estimate: "mixed",
	relative: "physical",
};

/** What `analyze()` read amounts with: weighing a mention again needs the same. */
interface Scales {
	database: Database;
	overrides: Record<string, number>;
	lang?: string;
}

/** A format 1 mention as `analyze()` weighed it. */
type WeighedMention = AnalyzedMentionFields &
	QuantityHolder & { id?: string; name?: string };

/**
 * A mention's method. Format 1 says `physical` or `explicit` for a sum whose
 * terms were weighed in several ways (`{1 cup + 20 g}` with no estimate),
 * the same word as for a single method: the terms are weighed again, with
 * what `analyze()` read them with, and the answer counts only when it gives
 * format 1's own method back (the same database, overrides and language).
 */
function methodOf(mention: WeighedMention, scales: Scales): Mass2["method"] {
	const method = mention.conversionMethod!;
	if (method !== "physical" && method !== "explicit") return METHOD[method];
	const terms = termsOfUsage(mention);
	if (terms.length < 2) return METHOD[method];
	const { known, unknown } = massOfTerms(
		terms,
		scales.database,
		mention.name || mention.id,
		scales.overrides,
		scales.lang,
	);
	const several =
		unknown.length === 0 &&
		new Set(known.map((k) => k.method)).size > 1 &&
		methodOfTerms(known) === method;
	return several ? "mixed" : METHOD[method];
}

/** Grams with the relative precision of quantities (RFC 3.3): 0.004 g stays. */
function grams(g: number): number {
	return roundQuantity(g);
}

/** The mass of one mention; with no `scales`, a sum keeps format 1's method. */
function massOf(
	fields: AnalyzedMentionFields,
	scales?: Scales,
): Mass2 | undefined {
	const { normalizedMass, conversionMethod } = fields;
	if (normalizedMass === undefined || conversionMethod === undefined)
		return undefined;
	const g = grams(normalizedMass);
	const method = scales
		? methodOf(fields as WeighedMention, scales)
		: METHOD[conversionMethod];
	const mass: Mass2 = { g, method };
	if (fields.isEstimate || conversionMethod === "estimate")
		mass.estimate = true;
	const purchasing =
		fields.purchasingMass !== undefined
			? grams(fields.purchasingMass)
			: undefined;
	if (purchasing !== undefined && purchasing !== g)
		mass.purchasing = purchasing;
	return mass;
}

/** The mass of a shopping entry: a sum, with no method (RFC 7.6.4). */
function lineMassOf(fields: AnalyzedMentionFields): AggregateMass2 | undefined {
	const mass = massOf(fields);
	if (!mass) return undefined;
	const { method: _, ...sum } = mass;
	return sum;
}

/** Adds `bakers` and `mass` to a token, after kitchen's keys. */
function weigh(
	token: { bakers?: number; mass?: Mass2 },
	fields: AnalyzedMentionFields,
	scales: Scales,
): void {
	if (fields.bakersPercentage !== undefined)
		token.bakers = fields.bakersPercentage;
	const mass = massOf(fields, scales);
	if (mass) token.mass = mass;
}

/** Adds `bakers` and `mass` to a shopping line, after kitchen's keys. */
function weighLine(
	line: { bakers?: number; mass?: AggregateMass2 },
	fields: AnalyzedMentionFields,
): void {
	if (fields.bakersPercentage !== undefined)
		line.bakers = fields.bakersPercentage;
	const mass = lineMassOf(fields);
	if (mass) line.mass = mass;
}

/**
 * Kitchen projects each element of a step to one token, in order, and each
 * alternative's options in order: the analyzed mention is read there. Text
 * does not line up (format 2 adds the blank between two elements as a string
 * of its own), so only the elements are paired.
 */
function weighContent(
	content: StepContent2[],
	source: readonly unknown[],
	scales: Scales,
): void {
	const elements = source.filter((token) => typeof token !== "string");
	let next = 0;
	content.forEach((token) => {
		if (typeof token === "string") return;
		const mention = elements[next++] as AnalyzedMentionFields & {
			options?: AnalyzedMentionFields[];
		};
		if (token.kind === "ingredient") weigh(token, mention, scales);
		else if (token.kind === "alternative" && token.of === "ingredient")
			token.options.forEach((option, j) => {
				const source = mention.options?.[j];
				if (source) weigh(option, source, scales);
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

/**
 * A sum of masses (RFC 7.6.4): `estimate` for an estimated sum, `missing`
 * (registry ids, each once) for an incomplete one, `g` left out when no mass
 * is known at all. The missing names of format 1 become registry ids.
 */
function aggregateOf(
	metrics: MassMetrics,
	ids: Map<string, string>,
	alsoMissing: readonly string[] = [],
): AggregateMass2 {
	const missing = [
		...new Set([
			...metrics.missingMassIngredients.map(
				(name) => ids.get(name) ?? slugify(name),
			),
			...alsoMissing,
		]),
	];
	const out: AggregateMass2 = {};
	if (metrics.totalMass > 0 || missing.length === 0)
		out.g = grams(metrics.totalMass);
	if (metrics.massStatus === "estimated") out.estimate = true;
	if (missing.length > 0) out.missing = missing;
	return out;
}

/** Every ingredient token of a section, alternatives' options included. */
function ingredientTokens(section: Section2): Record<string, unknown>[] {
	const out: Record<string, unknown>[] = [];
	const visit = (v: unknown): void => {
		if (Array.isArray(v)) v.forEach(visit);
		else if (typeof v === "object" && v !== null) {
			const o = v as Record<string, unknown>;
			if (o.kind === "ingredient") out.push(o);
			Object.values(o).forEach(visit);
		}
	};
	visit(section.steps);
	return out;
}

/**
 * A section's mass, on format 2's own rule (RFC 7.6.5): a reference to an
 * intermediate with no mass is missing (format 1 leaves references out, so
 * its sum could call itself complete), and a section with no ingredient has
 * no mass at all (format 1 says "incomplete", a safe fallback of its own).
 */
function sectionWithMass(
	section: Section2,
	source: AnalyzedSection,
	ids: Map<string, string>,
	registry: Record<string, unknown>,
): Section2 {
	const tokens = ingredientTokens(section);
	if (!source.metrics || tokens.length === 0) return section;
	const references = tokens
		.filter((t) => t.reference === true && t.mass === undefined)
		.map((t) => t.ref as string)
		// A reference to an intermediate never defined has no registry id to
		// list: `UNDEFINED_REFERENCE` says so (RFC 4.8, dangling references).
		.filter((ref) => ref in registry);
	// Key order of the type: `mass` just before `steps`.
	const { steps, ...head } = section;
	return {
		...head,
		mass: aggregateOf(source.metrics, ids, references),
		steps,
	};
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
function shoppingListOf(
	result: AnalyzedCompilationResult,
	sections: Section2[],
): { entries: ShoppingEntry2[]; refOf: Map<string, string> } {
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

	const entries = shoppingEntriesOf(source, mapped).map((entry, i) => {
		const from = source[i] as AnalyzedShoppingEntry;
		if (entry.kind === "alternative") {
			const options = (from as { options?: AnalyzedMentionFields[] }).options;
			entry.options.forEach((option, j) => {
				const fields = options?.[j];
				if (fields) weighLine(option, fields);
			});
		} else if (entry.kind === "composite") {
			const mass = lineMassOf(from);
			if (mass) entry.mass = mass;
		} else {
			const first = firstOf(entry.usageIds);
			const ref = first !== undefined ? refOf.get(first) : undefined;
			if (ref) entry.ref = ref;
			weighLine(entry, from);
		}
		return entry;
	});
	// `aggregateShoppingList` puts composites and alternatives last: back to
	// the contract order (RFC 4.6), and a single mention's fraction.
	const ordered = inMentionOrder(entries);
	keepMentionFractions(ordered, sections);
	return { entries: ordered, refOf };
}

// --- Warnings --------------------------------------------------------------

const NUTRITION_CODES = [
	WarningCode.MISSING_INGREDIENT,
	WarningCode.MISSING_MACROS,
	WarningCode.UNKNOWN_MASS,
] as const;

/**
 * Anchors the analyzer's nutrition warnings to the registry (RFC 7.6.10):
 * format 1 names the ingredient in the message only. Each one is
 * `warningTemplates[code]({ id })` for an id of the analyzed shopping list,
 * so the message every candidate id would give finds it back, by code, never
 * by reading the English. The id is the line's: its first mention's registry
 * id, as the line's `ref`.
 */
function anchorNutritionWarnings(
	warnings: Warning2[] | undefined,
	result: AnalyzedCompilationResult,
	ref: (lineId: string, usageIds: readonly string[]) => string | undefined,
): void {
	if (!warnings) return;
	const byMessage = new Map<string, string>();
	const add = (lineId: string | undefined, usageIds: readonly string[]) => {
		if (!lineId) return;
		const id = ref(lineId, usageIds);
		if (id === undefined) return;
		for (const code of NUTRITION_CODES)
			byMessage.set(`${code}::${warningTemplates[code]({ id: lineId })}`, id);
	};
	for (const entry of result.shopping_list as Entry[]) {
		if (entry.type === "composite") {
			for (const usage of (entry as CompositeItem).usage)
				add(usage.id as string, []);
			continue;
		}
		const items =
			entry.type === "alternative"
				? ((entry as { options?: ShoppingListItem[] }).options ?? [])
				: [entry as ShoppingListItem];
		for (const item of items) add(item.id, item.usageIds ?? []);
	}
	for (const w of warnings) {
		if (!(NUTRITION_CODES as readonly string[]).includes(w.code)) continue;
		const id = byMessage.get(`${w.code}::${w.message}`);
		if (id !== undefined && w.ref === undefined) w.ref = id;
	}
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

/**
 * The mass the nutrition figures rest on. Format 1 sums the masses that have
 * nutrition data; each mention it leaves out raised `UNKNOWN_MASS`,
 * `MISSING_INGREDIENT` or `MISSING_MACROS` once, anchored to the registry
 * above: those ids are `missing`. An ingredient without a quantity
 * (`@salt{}`) counts as a trace and is not missing (`calculateNutrition`).
 * Omitted when identical to `analysis.mass` (RFC 4.2.1).
 */
function basisOf(
	nutrition: NutritionMetrics,
	mass: AggregateMass2,
	warnings: readonly Warning2[] | undefined,
): AggregateMass2 | undefined {
	const missing = [
		...new Set(
			(warnings ?? [])
				.filter((w) => (NUTRITION_CODES as readonly string[]).includes(w.code))
				.map((w) => w.ref)
				.filter((ref): ref is string => ref !== undefined),
		),
	];
	const basis = nutrition.basis;
	if (!basis && missing.length === 0) return undefined;
	const out: AggregateMass2 = {};
	if (basis) out.g = grams(basis.mass);
	// Intentional: format 1 gives the basis the recipe's `massStatus`, so an
	// estimated mass left out of the basis still marks it (RFC 8).
	if (basis?.massStatus === "estimated") out.estimate = true;
	if (missing.length > 0) out.missing = missing;
	const same =
		out.g === mass.g &&
		out.estimate === mass.estimate &&
		(out.missing ?? []).join("\n") === (mass.missing ?? []).join("\n");
	return same ? undefined : out;
}

function nutritionOf(
	nutrition: NutritionMetrics,
	declared: Count2 | undefined,
	result: AnalyzedCompilationResult,
	database: Database,
	mass: AggregateMass2,
	warnings: readonly Warning2[] | undefined,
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
	const basis = basisOf(nutrition, mass, warnings);
	return {
		total: macrosOf(nutrition.total),
		...(perPortion ? { perPortion } : {}),
		...(nutrition.per100g ? { per100g: macrosOf(nutrition.per100g) } : {}),
		...(portions ? { portions } : {}),
		...(basis ? { basis } : {}),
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
 * `options.lang` is the `lang` `analyze()` ran with: a mention summing terms
 * weighed in several ways is weighed again, its units read in that language.
 */
export function toAnalyzed2(
	result: AnalyzedCompilationResult,
	database: Database,
	options?: Pick<AnalyzerOptions, "lang">,
): Analyzed2 {
	const compiled = toCompiled2(result as unknown as CompilationResult);
	const ids = idsByName(result);
	const scales: Scales = {
		database,
		overrides: parseDensityOverrides(result.meta),
		lang: options?.lang,
	};

	for (const [id, def] of Object.entries(compiled.registry.ingredients)) {
		if (def.intermediate || !isKnownIngredient(def.name, database)) continue;
		// Key order of the type: `canonical` right after `name`.
		const { name, ...rest } = def;
		compiled.registry.ingredients[id] = {
			name,
			canonical: resolveCanonicalId(def.name, database),
			...rest,
		};
	}

	const sections = compiled.sections.map((section, i) => {
		const source = result.sections[i] as AnalyzedSection;
		section.steps.forEach((step, j) => {
			const item = source.steps[j];
			if (step.kind === "step" && item?.type !== "comment" && item)
				weighContent(step.content, item.content, scales);
		});
		return sectionWithMass(section, source, ids, compiled.registry.ingredients);
	});

	// In kitchen's place, left out when empty as kitchen does.
	const { entries: shoppingList, refOf } = shoppingListOf(result, sections);
	if (shoppingList.length > 0) compiled.shoppingList = shoppingList;
	else delete compiled.shoppingList;

	anchorNutritionWarnings(compiled.warnings, result, (lineId, usageIds) => {
		if (lineId in compiled.registry.ingredients) return lineId;
		const first = firstOf(usageIds);
		const ref = first !== undefined ? refOf.get(first) : undefined;
		if (ref !== undefined) return ref;
		const slug = slugify(lineId);
		return slug in compiled.registry.ingredients ? slug : undefined;
	});

	const analysis: Analysis2 = { mass: aggregateOf(result.metrics, ids) };
	if (result.metrics.nutrition)
		analysis.nutrition = nutritionOf(
			result.metrics.nutrition,
			compiled.meta.portions,
			result,
			database,
			analysis.mass,
			compiled.warnings,
		);

	return {
		...compiled,
		stage: "analyzed",
		generator: `@gram-lang/analyzer@${ANALYZER_VERSION}`,
		sections,
		analysis,
	};
}
