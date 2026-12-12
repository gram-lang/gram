import type { z } from "zod";
import type { Macros } from "./nutrients";
import type { AnalyzerOptionsSchema, IngredientDataSchema } from "./schemas";

export type AnalyzerOptions = z.infer<typeof AnalyzerOptionsSchema>;

import type {
	IngredientUsage,
	CookwareUsage,
	ReferenceUsage,
	AlternativeGroup,
	ProcessedSection,
	CompilationResult,
	Warning,
	ShoppingListItem,
	CompositeItem,
	ConversionMethod,
} from "@gram-lang/kitchen";

export interface MassMetrics {
	totalMass: number;
	massStatus: "precise" | "estimated" | "incomplete";
	missingMassIngredients: string[];
}

export interface NutritionMetrics {
	/** The whole recipe, at the quantities it was compiled/scaled to. */
	total: Macros;
	/** Present whenever the portion count is known — see NutritionMetrics.portions. */
	perPortion?: Macros;
	/**
	 * Per 100 g of the ingredients that contributed macros (see `basis`).
	 * Independent of `portions`, so an unportioned recipe still gets a
	 * standardized basis.
	 *
	 * Gram models no cooking loss — no evaporation, no bake loss — so this is
	 * per 100 g of the *raw assembled* mixture, which understates a reduced
	 * stew or a baked loaf against a finished-product label.
	 */
	per100g?: Macros;
	/** The divisor `perPortion` was derived with, once resolved. */
	portions?: number;
	/**
	 * The denominator behind `per100g`, exposed so a UI can caveat the figure
	 * without recomputing it: `massStatus: "incomplete"` means the mass is a
	 * lower bound, and the density therefore an over-estimate.
	 */
	basis?: {
		mass: number;
		massStatus?: MassMetrics["massStatus"];
	};
	isEstimate: boolean;
	coverage: number;
	warnings?: Warning[];
}

export type IngredientData = z.infer<typeof IngredientDataSchema>;

/**
 * The fields `analyze()` adds to a mention. Since 1.7.0, `AnalyzedUsage` is
 * a union of one analyzed type per kind of `Usage` (a type, no longer an
 * interface), because `Usage` became a union of its kinds.
 */
export interface AnalyzedMentionFields {
	normalizedMass?: number;
	conversionMethod?: ConversionMethod;
	isEstimate?: boolean;
	purchasingMass?: number;
	bakersPercentage?: number;
}

type AnalyzerKey = keyof AnalyzedMentionFields;

/**
 * A kitchen type with the analyzer's fields taken from `AnalyzedMentionFields`
 * alone: kitchen declares them too, deprecated, and an intersection would
 * carry that deprecation into the analyzed types (in the editor and in the
 * JSON Schema). One kind at a time, so the union stays discriminated.
 */
type Analyzed<T> = Omit<T, AnalyzerKey> & AnalyzedMentionFields;

/** An analyzed ingredient mention. Since 1.7.0. */
export type AnalyzedIngredientUsage = Analyzed<IngredientUsage>;
/** An analyzed cookware mention. Since 1.7.0. */
export type AnalyzedCookwareUsage = Analyzed<CookwareUsage>;
/** An analyzed reference to an intermediate preparation. Since 1.7.0. */
export type AnalyzedReferenceUsage = Analyzed<ReferenceUsage>;
/** An analyzed alternative (`@a|@b`). Since 1.7.0. */
export type AnalyzedAlternativeGroup = Analyzed<AlternativeGroup>;

export type AnalyzedUsage =
	| AnalyzedIngredientUsage
	| AnalyzedCookwareUsage
	| AnalyzedReferenceUsage
	| AnalyzedAlternativeGroup;

/**
 * A plain entry of the analyzed shopping list: one ingredient in one unit
 * ladder, with the mass of the mentions it gathers. Since 1.7.0.
 */
export type AnalyzedShoppingListItem = Analyzed<ShoppingListItem>;

/**
 * A composite entry of the analyzed shopping list (`@jaune<@oeuf`): the
 * parent's mass is the sum of its children's, each weighed. Since 1.7.0.
 */
export type AnalyzedCompositeItem = Omit<CompositeItem, AnalyzerKey | "usage"> &
	AnalyzedMentionFields & {
		usage: Partial<AnalyzedUsage>[];
	};

/** Any entry of the analyzed shopping list. Since 1.7.0. */
export type AnalyzedShoppingEntry =
	| AnalyzedUsage
	| AnalyzedShoppingListItem
	| AnalyzedCompositeItem;

export interface AnalyzedSection extends ProcessedSection {
	ingredients: AnalyzedUsage[];
	cookware: AnalyzedUsage[];
	metrics?: MassMetrics;
}

export interface AnalyzedCompilationResult
	extends Omit<CompilationResult, "sections" | "metrics"> {
	sections: AnalyzedSection[];
	shopping_list: AnalyzedShoppingEntry[];
	metrics: CompilationResult["metrics"] &
		MassMetrics & {
			nutrition?: NutritionMetrics;
		};
}

export interface AnalysisResult {
	result: AnalyzedCompilationResult;
	missingIngredients: string[];
}
