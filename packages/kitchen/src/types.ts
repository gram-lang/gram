import type {
	QuantityValueAST,
	RelativeQuantityAST,
	RatioQuantityAST,
	RatioTermAST,
	TextQuantityAST,
	Meta,
	ImportDecl,
	Location,
} from "@gram-lang/parser";
import type { Warning } from "./warnings";
import type { ShoppingListItem, CompositeItem } from "./shopping";
import type { InvalidPart, QuantityPart } from "./terms";

/**
 * A ratio as written (`1 / 100 g @&flour`, `~{15 min / 500 g @&roast}`),
 * kept so it can be resolved again from what was written (scaling,
 * analysis), never from an amount already resolved. Since 1.5.0.
 */
export interface RatioSpec {
	/**
	 * The amount per target amount, in the unit written (`1`, `15 g`). On a
	 * timer, its duration as read (`15 min`, `1:30 h` as `90 min`).
	 */
	numerator: { value: QuantityValueAST; unit?: string | null };
	/** The target amount: `value` 1 when no number is written (`/ L`, `/ @&cutlet`). */
	denominator: { value: number; unit?: string | null };
	/** The target as written (`flour`, `dough`). */
	target: string;
	/** The target's id: an ingredient's, or an intermediate's. */
	targetId: string;
	referenceType: "variable" | "ingredient";
	/** As written between the braces (`1 / 100 g @&flour`). */
	raw: string;
	/** Where it is written, so a warning raised later (analyzer) points at it. */
	loc?: Location;
	/** The target was not found where it should be: never resolved. */
	isGhost?: boolean;
}

/**
 * One side of a pending ratio, as the compiled JSON carries it: the parser's
 * term, with `value` and `unit` absent where the parser writes `null` (the
 * compiled result drops `null` fields). Since 1.7.0.
 */
export interface PendingRatioTerm extends Omit<RatioTermAST, "value" | "unit"> {
	value?: QuantityValueAST | null;
	unit?: string | null;
}

/**
 * A ratio not resolved yet, as `qty` keeps it: the parser's node without its
 * `loc`. It waits for the analyzer (a density, a unit weight), or never
 * resolves (a warning says why). Since 1.5.0; its terms are
 * `PendingRatioTerm` since 1.7.0.
 */
export interface PendingRatio
	extends Omit<RatioQuantityAST, "loc" | "numerator" | "denominator"> {
	numerator: PendingRatioTerm;
	denominator: PendingRatioTerm;
}

/** A share of another ingredient (`70% @&flour`), as 1.3.0 published it. */
export interface PercentFormula {
	raw: string;
	target: string;
	percent: number;
	isGhost?: boolean;
}

/** An amount per amount of another ingredient (`1 / 100 g @&flour`). Since 1.5.0. */
export interface RatioFormula {
	/** As written between the braces. */
	raw: string;
	target: string;
	ratio: RatioSpec;
	isGhost?: boolean;
}

// The compiled-JSON shape kept on a Usage for its composite-child info
// (`@juice{150ml}<@lemon{1}`) — deliberately narrower than the parser's
// CompositeAST: createCleanUsage() (utils.ts) strips AST-only fields
// (`type`, `loc`) when copying from the AST node, so reusing CompositeAST
// here would claim fields this shape never actually carries.
export interface UsageComposite {
	// Always set — CompositeAST.parent is a mandatory, non-empty grammar
	// capture (`<@parentname`); createCleanUsage's `if (item.composite.parent)`
	// guard is defensive, not a real "might be absent" case.
	parent: string;
	quantity?: number | QuantityValueAST;
	unit?: string;
	/** The terms of a sum (`<@eggs{1 lb + 4 oz}`), like `Usage.parts`. Since 1.5.0. */
	parts?: QuantityPart[];
	/**
	 * A number Gram refused, as written: a fraction over zero (`1/0`,
	 * `1 1/0`, `1/0-2`). It has no value, so the amount reads as if no number
	 * had been written (the compiler says so with INVALID_QUANTITY); kept so
	 * a reader can show what the author wrote. Omitted otherwise. Since 1.8.0.
	 */
	invalidNumber?: string;
	/** The refused terms of a sum, like `Usage.invalidParts`. Since 1.8.0. */
	invalidParts?: InvalidPart[];
	/** A share or a ratio whose number Gram refused, as written, like `Usage.invalidQuantity`. Since 1.8.0. */
	invalidQuantity?: string;
	preparation?: string;
}

export interface RegistryEntry {
	id: string;
	name: string;
	default_unit?: string | null;
	is_composite?: boolean;
	parent?: string;
	is_intermediate?: boolean;
	// Set only on a leaf synthesized by the module composer for a `--stock`ed
	// `@use` import (module-imports RFC, "stock" mechanism) — consulted only
	// by `db-sync.ts`'s DB-export exclusion, so this per-recipe synthetic
	// nutrition profile never leaks into the shared `ingredients.yaml`.
	is_module_synthetic?: boolean;
}

// `ast.imports` entries that never resolved into a splice — either genuinely
// unresolved (`MODULE_NOT_FOUND`, degraded registration in processor.ts) or,
// since the "stock" mechanism, a successfully-resolved-but-deliberately-
// unspliced `--stock`ed import. `registryKind`/`title` are set only by
// `@gram-lang/modules`'s composer, post-resolution — the parser itself never
// produces either field.
export interface DeferredImport extends ImportDecl {
	// Which `RegistryEntry` shape processSections' §C.4 degraded-registration
	// path should synthesize for each of this import's bindings, and whether
	// it should raise `MODULE_NOT_FOUND` — kitchen's own vocabulary for a hint
	// the composer already knows, rather than kitchen re-deriving it from a
	// module-specific "stocked" flag. Absent means "nothing more is known
	// about this import" (raw parser output — no composition ran, or this one
	// specifically never resolved): treated the same as `"intermediate"`.
	registryKind?: "intermediate" | "module_synthetic";
	title?: string | null;
}

export interface Registry {
	ingredients: Map<string, RegistryEntry>;
	cookware: Map<string, { id: string; name: string }>;
	warnings: Warning[];
}

export interface Context {
	warnings: Warning[];
	intermediateDecl: string | null;
	/** The registry ids (slugs) of the raw ingredients written so far. */
	seenNames: Set<string>;
	definedIntermediates: Set<string>;
	usedIntermediates: Set<string>;
	currentSectionIntermediates: Set<string>;
	globalScopes: Map<string, string>;
	// Per-compilation counter for `usageId` — must be created fresh for every
	// compile() call so ids stay deterministic and never leak across compilations.
	usageCounter: { value: number };
}

/**
 * How `analyze()` (`@gram-lang/analyzer`) weighed a mention or a shopping
 * entry: `compile` never sets it. Since 1.7.0.
 */
export type ConversionMethod =
	| "physical"
	| "density"
	| "unit_weight"
	| "default"
	| "explicit"
	| "estimate"
	| "relative";

/**
 * The fields every mention can carry, whatever it is. The four kinds below
 * all extend it, so reading `usage.qty` or `usage.options` on a `Usage`
 * still type-checks; the kinds only narrow `type`, `id`, `name` and
 * `options`. Since 1.7.0.
 */
export interface MentionFields {
	id: string;
	qty?:
		| number
		| string
		| QuantityValueAST
		| RelativeQuantityAST
		| PendingRatio
		| TextQuantityAST;
	unit?: string | null;
	/**
	 * The terms of a sum (`{1 cup - 2 tbsp}`), as written, `qty` / `unit`
	 * being what they amount to (`14 tbsp`). A sum of several families
	 * (`{1 cup + 20 g}`) has no `qty` and keeps its text in `unit`; a sum
	 * Gram refused (`INVALID_QUANTITY`) has `parts` only. Absent for a
	 * single quantity. Since 1.5.0.
	 */
	parts?: QuantityPart[];
	/**
	 * A number Gram refused, as written: a fraction over zero (`1/0`,
	 * `1 1/0`, `1/0-2`). It has no value, so the amount reads as if no number
	 * had been written (the compiler says so with INVALID_QUANTITY); kept so
	 * a reader can show what the author wrote. Omitted otherwise. Since 1.8.0.
	 */
	invalidNumber?: string;
	/**
	 * The terms of a sum whose number Gram refused, left out of `parts`,
	 * each with its place among the terms written. Omitted otherwise.
	 * Since 1.8.0.
	 */
	invalidParts?: InvalidPart[];
	/**
	 * A share or a ratio whose number Gram refused (`{1/0% &dough}`,
	 * `{1/0 / 100 g @&flour}`), as written, spacing normalized: its number
	 * alone (`invalidNumber`) does not say what was written. The mention
	 * reads as if no amount had been written: no `formula`, no
	 * `dependencies`. Omitted otherwise. Since 1.8.0.
	 */
	invalidQuantity?: string;
	modifiers?: string[];
	fixed?: boolean;
	alias?: string | null;
	preparation?: string | null;
	composite?: UsageComposite | null;
	isCircular?: boolean;
	dependencies?: string[];
	/**
	 * The amount comes from another ingredient: a share (`percent`), or since
	 * 1.5.0 a ratio (`ratio`). Tell them apart with `"percent" in formula`.
	 */
	formula?: PercentFormula | RatioFormula;
	/**
	 * Identifies this mention within one compilation: the token in a step's
	 * `content` and its entry in the section's `ingredients` or `cookware`
	 * share it. Not stable across compilations: never store it. Since 1.7.0.
	 */
	usageId?: string;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Read `usageId` instead (same value). (Ref: json-internal-usage-ids) */
	// @remove-in: 2.0.0 [json-internal-usage-ids]
	_usageId?: string;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedUsage). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	normalizedMass?: number;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedUsage). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	conversionMethod?: ConversionMethod;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedUsage). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	isEstimate?: boolean;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedUsage). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	purchasingMass?: number;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedUsage). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	bakersPercentage?: number;
}

/**
 * An ingredient mention (`@flour{500g}`). It has no `type` in 1.7: tell it
 * from a cookware mention with `tokenKind(token, section)`, never from the
 * absence of `type` (deprecated, `json-mention-without-type`). Since 1.7.0.
 */
export interface IngredientUsage extends MentionFields {
	// @remove-in: 2.0.0 [json-mention-without-type] becomes `type: "ingredient"`
	type?: undefined;
	options?: undefined;
	name?: string;
}

/**
 * A cookware mention (`#bowl`). Same shape as an ingredient mention in 1.7;
 * see `IngredientUsage`. Since 1.7.0.
 */
export interface CookwareUsage extends MentionFields {
	// @remove-in: 2.0.0 [json-mention-without-type] becomes `type: "cookware"`
	type?: undefined;
	options?: undefined;
	name?: string;
}

/** A reference to an intermediate (`&dough{200g}`). Since 1.7.0. */
export interface ReferenceUsage extends MentionFields {
	type: "reference";
	/** The name as written, trailing punctuation removed. */
	name: string;
	options?: undefined;
}

/**
 * Interchangeable options (`@butter|@margarine`, `#whisk|#fork`): all
 * ingredients or all cookware, never mixed. Every group shares the id
 * `"alternative"` and has no `usageId`; its options are mentions with
 * their own. Since 1.7.0.
 */
export interface AlternativeGroup extends MentionFields {
	id: "alternative";
	type: "alternative";
	options: StepToken[];
	name?: string;
}

/**
 * Any mention: ingredient, cookware, reference or alternative group. Narrow
 * it with `tokenKind(token, section)`.
 */
export type Usage =
	| IngredientUsage
	| CookwareUsage
	| ReferenceUsage
	| AlternativeGroup;

export interface ProcessedComment {
	type: "comment";
	value: string;
	kind: "line" | "block";
}

export interface ProcessedDeclaration {
	type: "declaration";
	name: string;
	id: string;
}

export interface ProcessedTimer {
	type: "timer";
	name?: string;
	isPassive?: boolean;
	/** The duration as written between the braces (`1h30`, `1:30 h`, `5'30"`). */
	raw?: string;
	/**
	 * The duration in `unit`: as written for a single unit (`1.5 h`), in the
	 * smallest unit written otherwise (`1h20` is `80 min`). Absent when the
	 * duration is refused (only `raw` is kept, with a warning).
	 */
	quantity?: number | string | QuantityValueAST;
	unit?: string;
	/** The duration the schedule uses, in minutes (the middle of a range). */
	minutes?: number;
	/**
	 * A proportional time (`~{15 min / 500 g @&roast}`): `quantity`, `unit`
	 * and `minutes` come from it, absent until its target's amount is known.
	 * Omitted for any other timer. Since 1.5.0.
	 */
	ratio?: RatioSpec;
}

export interface ProcessedTemperature {
	type: "temperature";
	name?: string;
	text?: string;
	/**
	 * A number Gram refused, as written (`^{1/0-200 °C}` gives `1/0-200`,
	 * `text` holding the rest). Omitted otherwise. Since 1.8.0.
	 */
	invalidNumber?: string;
	quantity?: QuantityValueAST;
	unit?: string;
	/**
	 * The note glued to the temperature (`^{160°C}(fan)`): words for the
	 * cook, never read by Gram. Omitted when there is none. Since 1.5.0.
	 */
	note?: string;
	/**
	 * The canonical value in degrees Celsius (the middle of a range, like
	 * `ProcessedTimer.minutes`), rounded to 0.01 °C, halves away from zero.
	 * Omitted for a temperature in words, without a number, or without a
	 * recognized unit (`°C` or `°F`). Since 1.7.0.
	 */
	celsius?: number;
	/**
	 * The bounds of a range (`^{350-375°F}`) in degrees Celsius, in the order
	 * written, rounded like `celsius`. Omitted for anything but a range.
	 * Since 1.7.0.
	 */
	celsiusRange?: { min: number; max: number };
}

/**
 * A target state (`until ={ribbon stage}`), the one technical name of which is
 * "checkpoint": the state that ends a step, in the cook's words, never read
 * by Gram. It stays in `content` where it was written, so the sentence reads
 * whole. Since 1.5.0.
 */
export interface ProcessedCheckpoint {
	type: "checkpoint";
	/** The state to reach, as written (`ribbon stage`). */
	state: string;
	/**
	 * How to check it (`={coats the spoon}(a finger leaves a clean line)`).
	 * Omitted when there is none.
	 */
	note?: string;
}

/**
 * `unit`/`sign`/`value`/`minutes` are only present when the section's
 * `~{...}` annotation resolved to a valid signed duration; an unrecognized
 * unit or free text degrades to `{ raw }` only (still displayable, but
 * flagged via a MISSING_UNIT/INVALID_UNIT warning — see processRetroPlanning
 * in processor.ts).
 */
export interface RetroPlanning {
	raw: string;
	sign?: 1 | -1;
	value?: number;
	unit?: "d" | "h" | "min";
	minutes?: number;
}

/**
 * A single element inside a processed step's `content` array. Plain narrative
 * text is a bare `string`; ingredients/cookware/references/alternatives are
 * the `Usage` union; everything else carries its own `type` discriminant.
 * Read the kind of any token with `tokenKind(token, section)`. These are the compiler's actual output
 * tokens — a deliberately separate, lowercase vocabulary from the parser's
 * PascalCase `ASTNodeType` (which only describes the input AST).
 */
export type StepToken =
	| string
	| Usage
	| ProcessedDeclaration
	| ProcessedTimer
	| ProcessedTemperature
	| ProcessedCheckpoint
	| ProcessedComment;

export interface ProcessedStep {
	type: "step";
	action?: string; // The explicit action verb (e.g. "Mix")
	// Deprecated timing data (see `schedule`)
	/** @deprecated Since 1.4.0, will be removed in 2.0.0. Read the `step` blocks of `schedule.blocks` instead. (Ref: kitchen-step-timings) */
	timings: {
		start: number; // Global start time (in minutes, relative to T=0)
		end: number; // Global end time (when the cook is free)
		activeDuration: number; // How long the cook is blocked on this step
	};
	/** @deprecated Since 1.4.0, will be removed in 2.0.0. Read the `passive` blocks of `schedule.blocks` instead. (Ref: kitchen-step-background-tasks) */
	backgroundTasks?: Array<{
		name?: string; // E.g., "baking" or the timer name
		duration: number; // In minutes
		startOffset: number; // Relative to step start
	}>;
	content: StepToken[];
	intermediate_preparation?: string;
}

export type ProcessedStepItem = ProcessedStep | ProcessedComment;

export interface ProcessedSection {
	/** Absent when the section has no title. */
	title?: string | null;
	ingredients: Usage[];
	cookware: Usage[];
	steps: ProcessedStepItem[];
	intermediate_preparation?: string;
	retro_planning?: RetroPlanning | null;
}

import type {
	MiseEnPlaceItem,
	Schedule,
	ScheduleBlock,
	ScheduleDay,
	SectionMiseEnPlace,
	TaskGraph,
	TimeBreakdownItem,
} from "@gram-lang/scheduler";

// Defined by the scheduler, which lays them out; part of the compiled JSON.
export type {
	MiseEnPlaceItem,
	Schedule,
	ScheduleBlock,
	ScheduleDay,
	SectionMiseEnPlace,
	TimeBreakdownItem,
};

export interface CompilationResult {
	/** Version of the compiler that produced this JSON: "@gram-lang/kitchen@<version>". */
	generator: string;
	/** Absent when the recipe has no title. */
	title?: string | null;
	/** Absent when the recipe has no title. */
	slug?: string | null;
	meta: Meta;
	scaleFactor?: number;
	registry: {
		ingredients: Record<string, RegistryEntry>;
		cookware: Record<string, { id: string; name: string }>;
	};
	shopping_list: (ShoppingListItem | CompositeItem | Usage)[];
	cookware: Usage[];
	sections: ProcessedSection[];
	warnings: Warning[];
	metrics: {
		preparationTime: number; // Estimated mise-en-place time (sum of miseEnPlace[].duration)
		/** @deprecated Since 1.4.0, will be removed in 2.0.0. Use `schedule.activeTime`, which plans a range on its longest figure. (Ref: kitchen-metrics-active-time) */
		activeTime: number; // Sum of blocking work time (default step durations + active timers; a range counts as its average)
		/** @deprecated Since 1.4.0, will be removed in 2.0.0. Use `schedule.totalTime` / `schedule.idleTime`. (Ref: kitchen-metrics-times) */
		idleTime: number; // Duration of passive background tasks / waiting
		/** @deprecated Since 1.4.0, will be removed in 2.0.0. Use `schedule.totalTime` / `schedule.idleTime`. (Ref: kitchen-metrics-times) */
		totalTime: number; // preparationTime + activeTime + idleTime
		/** @deprecated Since 1.4.0, will be removed in 2.0.0. Use `miseEnPlace[].items` and `schedule.blocks`. (Ref: kitchen-metrics-breakdowns) */
		activeBreakdown?: TimeBreakdownItem[]; // Added for exact tooltip calculation
		/** @deprecated Since 1.4.0, will be removed in 2.0.0. Use `miseEnPlace[].items` and `schedule.blocks`. (Ref: kitchen-metrics-breakdowns) */
		prepBreakdown?: TimeBreakdownItem[];
		/** @deprecated Since 1.4.0, will be removed in 2.0.0. Use `miseEnPlace[].items` and `schedule.blocks`. (Ref: kitchen-metrics-breakdowns) */
		totalBreakdown?: TimeBreakdownItem[]; // The critical path
	};
	/** What preparing each section costs — independent of the chosen schedule. */
	miseEnPlace: SectionMiseEnPlace[];
	/**
	 * Every task of the recipe and what it waits for: the source of truth the
	 * scheduler lays out, independent of any option.
	 */
	tasks: TaskGraph;
	/**
	 * The default timeline (mise en place right before each section, shortest
	 * rests), laid out from `tasks`. Any other combination comes from
	 * `layout(tasks, options)`, with no need to compile again.
	 */
	schedule: Schedule;
}
