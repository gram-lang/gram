/**
 * The single source of truth for which nutrients Gram knows about, in display
 * order.
 *
 * This table used to be written out by hand in six places (this schema, the
 * recipe-level aggregation, `gram db enrich`, `gram db lint`, `gram db search`
 * and the language server's hover), and they had drifted into three different
 * sets: `db enrich` could never propose `mono_fat`/`poly_fat` even though
 * `db lint` validated them, and the recipe totals silently dropped every fat
 * subtype and alcohol. Everything that enumerates nutrients now derives from
 * here instead.
 *
 * - `unit` is the unit values are stored in *in the database*. Keeping it here
 *   is what settles the sodium ambiguity that made the LSP hover multiply by
 *   1000 while the analyzer treated the same field as milligrams.
 * - `dp` is the decimal precision used when rounding an aggregated total.
 * - `parent` marks a sub-macro whose value is included in another's. It drives
 *   both the database coherence checks (`sat+mono+poly <= fat`) and the
 *   "— of which …" indentation when a nutrient is displayed.
 * - `label` is the canonical English name. Localized surfaces translate it via
 *   @gram-lang/i18n keyed by `key`; the language server and `gram db search`
 *   use it directly.
 *
 * The order is the one nutrition declarations conventionally use (energy, fat
 * and its subtypes, carbohydrate and its subtypes, fibre, protein, salt), so
 * every sub-macro follows its parent and a consumer can render the list top to
 * bottom without reordering. It is also the key order of the emitted JSON.
 */
export const NUTRIENTS = [
	{
		key: "calories",
		label: "Calories",
		unit: "kcal",
		dp: 0,
		required: true,
		parent: null,
	},
	{ key: "fat", label: "Fat", unit: "g", dp: 1, required: true, parent: null },
	{
		key: "sat_fat",
		label: "Saturates",
		unit: "g",
		dp: 1,
		required: false,
		parent: "fat",
	},
	{
		key: "mono_fat",
		label: "Mono-unsaturates",
		unit: "g",
		dp: 1,
		required: false,
		parent: "fat",
	},
	{
		key: "poly_fat",
		label: "Poly-unsaturates",
		unit: "g",
		dp: 1,
		required: false,
		parent: "fat",
	},
	{
		key: "carbs",
		label: "Carbohydrates",
		unit: "g",
		dp: 1,
		required: true,
		parent: null,
	},
	{
		key: "sugar",
		label: "Sugars",
		unit: "g",
		dp: 1,
		required: false,
		parent: "carbs",
	},
	{
		key: "fiber",
		label: "Fiber",
		unit: "g",
		dp: 1,
		required: false,
		parent: null,
	},
	{
		key: "protein",
		label: "Protein",
		unit: "g",
		dp: 1,
		required: true,
		parent: null,
	},
	{
		key: "sodium",
		label: "Sodium",
		unit: "mg",
		dp: 0,
		required: false,
		parent: null,
	},
	{
		key: "alcohol",
		label: "Alcohol",
		unit: "g",
		dp: 1,
		required: false,
		parent: null,
	},
] as const;

export type NutrientDef = (typeof NUTRIENTS)[number];
export type NutrientKey = NutrientDef["key"];
export type NutrientUnit = NutrientDef["unit"];

type RequiredNutrientKey = Extract<NutrientDef, { required: true }>["key"];
type OptionalNutrientKey = Exclude<NutrientKey, RequiredNutrientKey>;

/**
 * One nutrient profile: per 100 g for a database entry, per whole recipe /
 * portion / 100 g for an analyzed one. A plain type over NUTRIENTS, without
 * zod, so the JSON Schema generator can read it; `schemas.ts` checks that
 * `NutritionSchema` validates exactly this shape. Re-exported by `./schemas`.
 */
export type Macros = { [K in RequiredNutrientKey]: number } & {
	[K in OptionalNutrientKey]?: number;
};

/**
 * Salt, in grams, from sodium in milligrams (salt = sodium × 2.5), rounded to
 * two decimals: a pinch would read 0 at one.
 *
 * The database stores sodium, but a reader is shown salt, in every view and
 * every language: it is what a French or European label shows, what a cook
 * measures, and what the reference intakes below are expressed in. Showing
 * sodium in one language and salt in another would make the same recipe read
 * differently depending on who opens it.
 */
export function saltFromSodium(sodiumMg: number): number {
	return Math.round(sodiumMg * 0.25) / 100;
}

/**
 * The reference intakes of an average adult (8400 kJ / 2000 kcal), from the
 * EU regulation on food information (1169/2011, annex XIII), keyed by the
 * keys of `NUTRIENTS`, with `salt` in place of `sodium`. A nutrient with no
 * reference intake there (fibre, the unsaturated fats, alcohol) has none here
 * either.
 */
export const REFERENCE_INTAKES: Readonly<Record<string, number>> = {
	calories: 2000,
	fat: 70,
	sat_fat: 20,
	carbs: 260,
	sugar: 90,
	protein: 50,
	salt: 6,
};

/**
 * A value as a percentage of its reference intake, rounded to a whole
 * percent, or undefined when the nutrient has none.
 */
export function referenceIntakePercent(
	key: string,
	value: number,
): number | undefined {
	const reference = REFERENCE_INTAKES[key];
	if (!reference) return undefined;
	return Math.round((value / reference) * 100);
}

/** Kilocalories to kilojoules, as a label shows energy (1 kcal = 4.184 kJ). */
export function kcalToKj(kcal: number): number {
	return Math.round(kcal * 4.184);
}
