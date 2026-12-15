/**
 * The compiled JSON, format 2 (experimental until 2.0): the public contract
 * of `compile(ast, { format: 2 })`, specified by the format 2 RFC (v0.2).
 *
 * Written apart from the internal types on purpose: no type here derives
 * from one of `../types` (no `Omit<>`, no `extends`), so a change inside the
 * compiler never changes the contract by accident. Every boolean defaults to
 * `false` and is omitted when false; every optional key is omitted rather
 * than set to `null`.
 */

import type { Schedule2, Task2 } from "@gram-lang/scheduler/format2";

// The planning types live in the scheduler, which `layout()` reads them with
// and which cannot import kitchen (format 2 RFC 2.1): re-exported here.
export type {
	PrepItem2,
	Schedule2,
	ScheduleBlock2,
	ScheduleDay2,
	Task2,
	TaskDuration2,
} from "@gram-lang/scheduler/format2";

/**
 * How `analyze()` turned a mention's amount into grams. Never `relative`
 * (a formula says so itself) nor `estimate` (the `estimate` flag does).
 * `mixed`: a sum of terms weighed in several ways (`{1 cup + 20 g}`, by
 * density and by weight).
 */
export type ConversionMethod2 =
	| "physical"
	| "density"
	| "unitWeight"
	| "default"
	| "explicit"
	| "mixed";

/**
 * A value with no unit, its unit being in its key (`portions`, `celsius`,
 * `seconds`): an exact number or a range (same `kind` as `Amount2`).
 */
export type Value2 =
	| { kind: "single"; value: number }
	| { kind: "range"; min: number; max: number };

/** A count of portions. */
export type Count2 = Value2;

export interface Meta2 {
	title?: string;
	description?: string;
	category?: string;
	date?: string;
	lastUpdated?: string;
	language?: string;
	/** A number or a range of portions (`portions: 4`, `portions: 6-7`). */
	portions?: Count2;
	makes?: string;
	notes?: string;
	author?: string[];
	source?: string[];
	tags?: string[];
	/** By registry id, not by the name written in the frontmatter. */
	densities?: Record<string, number>;
	/**
	 * What Gram does not read, kept as written: unknown keys, deprecated keys
	 * (`servings`, `yield`, `yields`) and known keys whose value it cannot read.
	 */
	custom?: Record<string, string | string[]>;
}

export interface IngredientDef2 {
	name: string;
	/** The id in ingredients.yaml (added by analyze; never on an intermediate). */
	canonical?: string;
	intermediate?: true;
	/**
	 * On a composite's parent. A child's parent lives on each mention
	 * (`composite.parent`): a child can have two (`COMPOSITE_PARENT_CONFLICT`).
	 */
	composite?: true;
	/** An ingredient synthesized by `@use --stock`. */
	synthetic?: true;
}

export interface CookwareDef2 {
	name: string;
}

export interface Registry2 {
	ingredients: Record<string, IngredientDef2>;
	cookware?: Record<string, CookwareDef2>;
}

export type AtomicAmount2 =
	| { kind: "single"; value: number; unit?: string }
	| { kind: "range"; min: number; max: number; unit?: string }
	| {
			kind: "fraction";
			num: number;
			den: number;
			value: number;
			unit?: string;
	  };

export interface CompoundPart2 {
	/** Text for a term whose number Gram refused (`1/0 tbsp`), as written. */
	amount: AtomicAmount2 | { kind: "text"; text: string };
	/** A term taken away (`{1 cup - 2 tbsp}`). */
	minus?: true;
}

export type Amount2 =
	| AtomicAmount2
	| { kind: "text"; text: string }
	| {
			kind: "compound";
			parts: CompoundPart2[];
			/** Present only when the terms add up in one family of units (never with a text part). */
			total?: AtomicAmount2;
	  };

export type FormulaStatus2 = "ghost" | "circular";

export type Formula2 =
	| {
			kind: "percent";
			percent: number;
			/** A registry id (an ingredient or an intermediate). */
			target: string;
			status?: FormulaStatus2;
	  }
	| {
			kind: "ratio";
			num: AtomicAmount2;
			den: { value: number; unit?: string };
			/** A registry id (an ingredient or an intermediate). */
			target: string;
			status?: FormulaStatus2;
	  };

export type RetroPlanning2 =
	/** A signed offset in the unit written (-1 for `~{-1d}`). */
	| { kind: "offset"; offset: number; unit: "d" | "h" | "min" }
	/** An anchor written but not read. */
	| { kind: "text"; text: string };

/** The mass of one mention. */
export interface Mass2 {
	/** Grams, with the relative precision of `roundQuantity`. */
	g: number;
	method: ConversionMethod2;
	estimate?: true;
	/** The mass to buy, when it differs from `g` (yield, peeling). */
	purchasing?: number;
}

/** A sum of masses: a section, a shopping entry, the whole recipe. */
export interface AggregateMass2 {
	/** The sum of the masses known; omitted when none is (`missing` then lists them). */
	g?: number;
	/** At least one mass summed is an estimate. */
	estimate?: true;
	/**
	 * Registry ids the sum leaves out, each once: present iff the sum is
	 * incomplete. An unknown mass, or for the nutrition basis no nutrition data.
	 */
	missing?: string[];
	/** Shopping entries only: the mass to buy, when it differs from `g`. */
	purchasing?: number;
}

export interface Section2 {
	/** Opaque, unique in the document: what tasks, days and warnings point to. */
	id: string;
	title?: string;
	/** Work day relative to service (0 = the day itself, -1 = the day before). Omitted when 0. */
	day?: number;
	/** Deadline in negative seconds before the end of the recipe (-129600 for -36h). */
	deadline?: number;
	retroPlanning?: RetroPlanning2;
	/** The id of the intermediate the section makes (`## Dough ->&dough`). */
	produces?: string;
	/**
	 * The id of the module insertion the section comes from (`ModuleEntry2.id`,
	 * declared by `@gram-lang/modules/format2`): only in a composed document.
	 */
	module?: string;
	/** Added by analyze. */
	mass?: AggregateMass2;
	steps: StepItem2[];
}

export type StepItem2 = Step2 | CommentToken2;

export interface Step2 {
	kind: "step";
	/** Opaque, unique in the document: the id of the step's task too. */
	id: string;
	action?: string;
	content: StepContent2[];
}

/** Rust: `#[serde(untagged)] enum StepContent2 { Text(String), Token(StepToken2) }`. */
export type StepContent2 = string | StepToken2;

export interface CompositeRef2 {
	/** The parent's id in registry.ingredients. */
	parent: string;
	/** `{ kind: "single", value: 1 }` when implicit (`<@lemon`). Omitted for an unresolved formula. */
	amount?: Amount2;
	formula?: Formula2;
	preparation?: string;
	/** The parent's cost is implicit (`<@lemon` with no amount). */
	implicit?: true;
}

export interface IngredientToken2 {
	kind: "ingredient";
	usageId: string;
	/** The id in registry.ingredients. */
	ref: string;
	amount?: Amount2;
	formula?: Formula2;
	alias?: string;
	preparation?: string;
	composite?: CompositeRef2;
	optional?: true;
	hidden?: true;
	fixed?: true;
	bakersBase?: true;
	/** A reference (`&dough`, `@&flour`). */
	reference?: true;
	/** Added by analyze. */
	bakers?: number;
	/** Added by analyze. */
	mass?: Mass2;
}

export interface CookwareToken2 {
	kind: "cookware";
	usageId: string;
	/** The id in registry.cookware. */
	ref: string;
	amount?: Amount2;
	alias?: string;
	preparation?: string;
	optional?: true;
	hidden?: true;
	/** `#=`: the amount does not follow the scale factor. */
	fixed?: true;
	/** `#&oven`. */
	reference?: true;
}

export type AlternativeToken2 =
	| { kind: "alternative"; of: "ingredient"; options: IngredientToken2[] }
	| { kind: "alternative"; of: "cookware"; options: CookwareToken2[] };

export interface DeclarationToken2 {
	kind: "declaration";
	/** The intermediate's id in registry.ingredients. */
	ref: string;
}

export interface TimerToken2 {
	kind: "timer";
	passive?: true;
	/**
	 * The name written (`~oven{4 min}`, `~_oven{30 min}`). On a passive timer it
	 * opens the track of that name (`Task2.track`); on an active one it is a label.
	 */
	name?: string;
	/** As written (RFC 4.4); omitted for an unresolved formula. */
	amount?: Amount2;
	formula?: Formula2;
	/** The duration in whole seconds, whenever `amount` is a time Gram reads. */
	seconds?: Value2;
	/** The id of the timer's own `passive` task; absent on an active timer. */
	task?: string;
}

export interface TemperatureToken2 {
	kind: "temperature";
	/** `^oven{200°C}`. */
	name?: string;
	/** A number, a range, a fraction or free text (`kind: "text"`). */
	amount?: Amount2;
	/** In °C, rounded to 0.01 °C, whenever the unit is °C or °F. */
	celsius?: Value2;
	/** `^{160°C}(fan)`. */
	note?: string;
}

export interface CheckpointToken2 {
	kind: "checkpoint";
	text: string;
	note?: string;
}

export interface CommentToken2 {
	kind: "comment";
	text: string;
}

export type StepToken2 =
	| IngredientToken2
	| CookwareToken2
	| AlternativeToken2
	| DeclarationToken2
	| TimerToken2
	| TemperatureToken2
	| CheckpointToken2
	| CommentToken2;

export interface UnaggregatedRef2 {
	usageId: string;
	reason: "text" | "unresolved" | "circular";
}

export interface ShoppingItem2 {
	kind: "item";
	/** The id in registry.ingredients (never the ingredients.yaml id). */
	ref: string;
	usageIds: string[];
	amount?: Amount2;
	unaggregated?: UnaggregatedRef2[];
	optional?: true;
	hidden?: true;
	fixed?: true;
	/** Added by analyze. */
	bakers?: number;
	/** Added by analyze. */
	mass?: AggregateMass2;
}

export interface CompositeChild2 {
	/** The child's id in registry.ingredients. */
	ref: string;
	usageIds: string[];
	amount?: Amount2;
	/** What the child draws on the parent (1 when implicit); omitted while a formula on the parent is unresolved. */
	parentAmount?: Amount2;
	implicit?: true;
	unaggregated?: UnaggregatedRef2[];
}

/**
 * `amount = max(children[].parentAmount) + direct.amount`, in the entry's
 * unit, when every term is known; otherwise `amount` is omitted and the
 * mentions concerned are in `unaggregated`. Optional from the start, for the
 * formulas on a parent planned in 1.9 (RFC 4.6, 3.4).
 */
export interface ShoppingComposite2 {
	kind: "composite";
	/** The parent's id in registry.ingredients. */
	ref: string;
	amount?: Amount2;
	direct?: {
		amount?: Amount2;
		usageIds: string[];
		unaggregated?: UnaggregatedRef2[];
	};
	children: CompositeChild2[];
	unaggregated?: UnaggregatedRef2[];
	optional?: true;
	/** The parent's own mass to buy (added by analyze). */
	mass?: AggregateMass2;
}

export interface ShoppingAlternative2 {
	kind: "alternative";
	options: ShoppingItem2[];
}

export type ShoppingEntry2 =
	| ShoppingItem2
	| ShoppingComposite2
	| ShoppingAlternative2;

export interface CookwareItem2 {
	kind: "item";
	ref: string;
	usageIds: string[];
	amount?: Amount2;
	optional?: true;
	fixed?: true;
}

export type CookwareEntry2 =
	| CookwareItem2
	| { kind: "alternative"; options: CookwareItem2[] };

/** UTF-16 code unit offsets, end excluded. */
export interface Location2 {
	start: number;
	end: number;
	uri?: string;
}

export interface Warning2 {
	/** A `WarningCode` literal (kitchen, analyzer, modules). */
	code: string;
	/** Canonical English, not part of the contract. */
	message: string;
	/** A section id (never its title nor its index). */
	section?: string;
	/** The registry id concerned, if any. */
	ref?: string;
	/** Which registry `ref` belongs to: set whenever `ref` is. */
	refKind?: "ingredient" | "cookware";
	/** The mention concerned, if any. */
	usageId?: string;
	/** Scalar values only. */
	data?: Record<string, string | number | boolean>;
	loc?: Location2;
}

export interface Compiled2 {
	format: 2;
	stage: "compiled";
	/** "@gram-lang/kitchen@<semver>" */
	generator: string;
	slug?: string;
	/** Present only when the recipe was scaled (scaleFactor !== 1). */
	scaleFactor?: number;
	meta: Meta2;
	registry: Registry2;
	sections: Section2[];
	shoppingList?: ShoppingEntry2[];
	cookware?: CookwareEntry2[];
	tasks?: Task2[];
	schedule?: Schedule2;
	warnings?: Warning2[];
}
