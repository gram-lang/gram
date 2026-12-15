/**
 * The analyzed JSON, format 2 (experimental until 2.0): the public contract
 * of `analyze()` in format 2, specified by the format 2 RFC (4.1, 4.8).
 *
 * Additive on purpose (invariant 4): every structure is kitchen's, whose
 * optional analyze keys (`canonical`, `mass`, `bakers`) are filled here;
 * only `stage`, `generator` and the `analysis` block differ from
 * `Compiled2`. Written apart from the internal types: nothing here derives
 * from `../types`.
 */
import type {
	AggregateMass2,
	Compiled2,
	Count2,
} from "@gram-lang/kitchen/format2";

/** One nutrient profile, in the canonical order of `NUTRIENTS`. */
export interface Macros2 {
	calories: number;
	fat: number;
	satFat?: number;
	monoFat?: number;
	polyFat?: number;
	carbs: number;
	sugar?: number;
	fiber?: number;
	protein: number;
	/** Milligrams. */
	sodium?: number;
	alcohol?: number;
}

/**
 * Per portion: one profile for an exact count, two for a range
 * (`smallest` = total / max, `largest` = total / min).
 */
export type PerPortion2 =
	| { kind: "single"; macros: Macros2 }
	| { kind: "range"; smallest: Macros2; largest: Macros2 };

export interface Nutrition2 {
	total: Macros2;
	/** Omitted when the portions are unknown or exactly 1 (equal to `total`). */
	perPortion?: PerPortion2;
	per100g?: Macros2;
	portions?: Count2;
	/**
	 * The mass the figures rest on: `missing` lists the ingredients left out
	 * for an unknown mass or no nutrition data. Omitted when equal to
	 * `analysis.mass`.
	 */
	basis?: AggregateMass2;
	/** Share of the mass that found its macros, from 0 to 1. */
	coverage: number;
	estimate?: true;
}

export interface Analysis2 {
	mass: AggregateMass2;
	nutrition?: Nutrition2;
}

export interface Analyzed2 extends Omit<Compiled2, "stage"> {
	stage: "analyzed";
	/** "@gram-lang/analyzer@<semver>" */
	generator: string;
	analysis: Analysis2;
}
