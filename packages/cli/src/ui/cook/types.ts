import type { TemperatureUnit } from "@gram-lang/renderer";
import type {
	CompilationResult,
	AggregatedIngredient,
	TokenKindContext,
} from "@gram-lang/kitchen";

export interface CookTimer {
	id: string;
	name: string;
	durationMs: number;
	/** The target states of its step, to check when it rings. Since 1.5.0. */
	checks?: string[];
}

export interface ActiveTimer extends CookTimer {
	startedAt: number;
	done: boolean;
}

export interface FlatStep {
	globalIndex: number;
	sectionIndex: number;
	sectionTitle: string | null;
	isFirstOfSection: boolean;
	sectionIngredients: AggregatedIngredient[];
	/**
	 * The section's cookware (`section.cookware`): the `TokenKindContext` that
	 * tells an ingredient from a piece of cookware sharing its id (`@pan{1}`
	 * and `#pan`).
	 */
	sectionCookware: TokenKindContext["cookware"];
	step: any; // ProcessedStep
	timers: CookTimer[];
}

export interface RecipeData {
	title: string | null;
	shoppingList: any[];
	steps: FlatStep[];
	registry: CompilationResult["registry"];
	massMap: Record<string, number>;
	/** The language of the cook's words (`Target:`), from the config. */
	lang?: string;
	/** The unit the temperatures are shown in (`--temperature-unit`). Since 1.7.0. */
	temperatureUnit?: TemperatureUnit;
}

export type Phase = "mise-en-place" | "section-start" | "cooking" | "end";
