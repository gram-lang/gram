import {
	type QuantityValueAST,
	type QuantityAST,
	type RelativeQuantityAST,
	type IngredientAST,
	type CookwareAST,
	type CompoundQuantityAST,
	type RatioQuantityAST,
	ASTNodeType,
} from "@gram-lang/parser";
import type { Usage, UsageComposite } from "./types";
import {
	isTermValue,
	QuantityOverflowError,
	resolveTimeUnit,
	round2,
	roundQuantity,
	scaleTermValue,
	termValueNumber,
	TIME_TO_MINUTES,
} from "@gram-lang/i18n/units";
import type { CompilerOptions } from "./core";
// Imported from "./scale/types" (not the "./scale" barrel) to avoid a cycle:
// "./scale" re-exports engine.ts, which itself imports from this file.
import { InvalidFactorError } from "./scale/types";
import { readSum } from "./compound";
import { type InvalidPart, writeSum } from "./terms";

/**
 * Deterministic short hash (djb2), used as a slug fallback when a name has no
 * letters/digits left to slugify (e.g. an emoji-only or purely symbolic
 * title) — a fixed 'unknown' fallback would collide across every such name.
 */
const shortHash = (input: string): string => {
	let hash = 5381;
	for (let i = 0; i < input.length; i++) {
		hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
	}
	return Math.abs(hash).toString(36).slice(0, 8);
};

/**
 * Ligatures spelled out as their letters. NFD leaves them whole (only NFKD
 * splits them, and NFKD would also rewrite `½`, `²` or full-width letters,
 * changing ids that exist today), so without this `ﬁne farine`, as pasted
 * from a PDF, and `fine farine` were two ingredients.
 */
const LIGATURES: Record<string, string> = {
	œ: "oe",
	æ: "ae",
	ĳ: "ij",
	ﬀ: "ff",
	ﬁ: "fi",
	ﬂ: "fl",
	ﬃ: "ffi",
	ﬄ: "ffl",
	ﬅ: "st",
	ﬆ: "st",
};
const LIGATURE = new RegExp(`[${Object.keys(LIGATURES).join("")}]`, "gu");

/**
 * Normalizes user-inputted strings (like ingredient names) into robust
 * identifiers (slugs), used globally as keys/IDs (e.g., "basmati-rice" from
 * "Basmati Rice") for reliable lookups and comparisons across ingredients and
 * databases.
 *
 * Latin diacritics are folded to their base letter via NFD normalization
 * (e.g. "crème" -> "creme") and ligatures to their letters ("œuf" ->
 * "oeuf", "ﬁne" -> "fine"), but non-Latin letters (CJK, Cyrillic, Arabic…)
 * have no such decomposition and are preserved as-is via `\p{L}`/`\p{N}`
 * rather than stripped — two recipes named in different non-Latin scripts
 * must not collide onto the same id.
 */
export const slugify = (text: string | number): string => {
	const slug = text
		.toString()
		.toLowerCase()
		.replace(LIGATURE, (l) => LIGATURES[l] ?? l)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[^\p{L}\p{N}]+/gu, "-")
		.replace(/^-+|-+$/g, "");
	return slug || shortHash(text.toString());
};

/**
 * Simplifies complex parsed Quantity AST structures into compact JSON-friendly formats.
 *
 * Extract raw numbers from simple single-value nodes, or preserve ranges and fractions
 * as clean objects. Explicitly ignores RelativeQuantities since their evaluation is
 * deferred to the analyzer.
 */
export const minifyQuantity = (
	q: QuantityValueAST | QuantityAST | RelativeQuantityAST | null | undefined,
): number | QuantityValueAST | undefined => {
	if (!q) return undefined;

	if (q.type === ASTNodeType.RelativeQuantity) return undefined;

	if (q.type === ASTNodeType.Quantity) {
		if (q.value && q.value.type === "single") return q.value.value;
		return q.value;
	}

	if (q.type === "single" && q.value !== undefined) return q.value;
	return q;
};

/**
 * Generates a unique, deterministic `usageId` for a Usage object. Shared by
 * every ingredient/cookware/reference usage across the compiler so ids never
 * collide, and compilation is reproducible (no snapshot flakiness).
 *
 * `counter` must be a fresh `{ value: 0 }` created per compile() call (see
 * `Context.usageCounter`) — never a module-level singleton, otherwise ids
 * leak across unrelated compilations sharing the same process.
 */
export const nextUsageId = (counter: { value: number }): string =>
	String(++counter.value);

/**
 * Keeps the numbers Gram refused in a quantity (`{1/0 g}`, `{1 cup + 1/0
 * tbsp}`, `{1/0% &dough}`) on the compiled holder, as written:
 * `invalidNumber` for a single quantity, `invalidParts` for the terms of a
 * sum. The amount itself still reads as if they had not been written (1.5.0,
 * INVALID_QUANTITY): these fields only let a reader show them. A share or a
 * ratio also keeps its whole quantity (`invalidQuantity`), since its number
 * alone does not say what was written: the share with the target its author
 * wrote (not a name composition gave it), the ratio as written. Spacing is
 * normalized, as everywhere a refused number is kept.
 */
export function keepInvalidNumbers(
	holder: {
		invalidNumber?: string;
		invalidParts?: InvalidPart[];
		invalidQuantity?: string;
	},
	node: { type: ASTNodeType } | null | undefined,
): void {
	if (node?.type === ASTNodeType.Quantity) {
		const n = (node as QuantityAST).invalidNumber;
		if (n) holder.invalidNumber = n;
	} else if (node?.type === ASTNodeType.CompoundQuantity) {
		const refused = (node as CompoundQuantityAST).terms.flatMap((term, at) => {
			if (!term.invalidNumber) return [];
			const part: InvalidPart = { at, invalidNumber: term.invalidNumber };
			const unit = term.unit?.trim();
			if (unit) part.unit = unit;
			if (term.minus) part.minus = true;
			return [part];
		});
		if (refused.length > 0) holder.invalidParts = refused;
	} else if (node?.type === ASTNodeType.RelativeQuantity) {
		const share = node as RelativeQuantityAST;
		if (!share.invalidNumber) return;
		const sigil = share.referenceType === "variable" ? "&" : "@&";
		holder.invalidNumber = share.invalidNumber;
		holder.invalidQuantity = `${share.invalidNumber}% ${sigil}${share.targetDisplayName ?? share.target}`;
	} else if (node?.type === ASTNodeType.RatioQuantity) {
		const ratio = node as RatioQuantityAST;
		// The first number refused, when both are (`1/0 / 1/0 g @&flour`).
		const n = ratio.numerator.invalidNumber ?? ratio.denominator.invalidNumber;
		if (!n) return;
		holder.invalidNumber = n;
		holder.invalidQuantity = ratio.raw.trim().replace(/\s+/g, " ");
	}
}

/**
 * Standardizes a raw step/section ingredient or cookware item into a clean, unified `Usage` object.
 *
 * Maps modifier symbols (?, -, &, *) to semantic names, handles fixed quantity states,
 * extracts cleaned quantities/units, and retains metadata like parent composite scopes or custom aliases.
 */
export const createCleanUsage = (
	item: IngredientAST | CookwareAST,
	id: string,
	counter: { value: number },
	_options?: CompilerOptions,
): Usage => {
	const usageId = nextUsageId(counter);
	// @remove-in: 2.0.0 [json-internal-usage-ids]
	const obj: Usage = { id, _usageId: usageId, usageId };
	const qtyNode = item.quantity;
	let cleanQty: number | QuantityValueAST | string | undefined;

	if (qtyNode) {
		if (qtyNode.type === ASTNodeType.TextQuantity) {
			cleanQty = qtyNode.value;
		} else if (qtyNode.type === ASTNodeType.Quantity) {
			cleanQty = minifyQuantity(qtyNode.value || qtyNode);
		} else if (qtyNode.type === ASTNodeType.RelativeQuantity) {
			cleanQty = minifyQuantity(qtyNode);
		} else if (qtyNode.type === ASTNodeType.CompoundQuantity) {
			// A sum: its terms, and what they amount to (the processor says
			// why when it is refused).
			const sum = readSum(qtyNode, item.loc);
			writeSum(obj, sum.terms, sum.problems.length > 0);
		}
	}
	keepInvalidNumbers(obj, qtyNode);

	if (cleanQty !== undefined) obj.qty = cleanQty;
	if (qtyNode && qtyNode.type === ASTNodeType.Quantity && qtyNode.unit) {
		obj.unit = qtyNode.unit;
	}

	if (item.modifiers && item.modifiers.length > 0) {
		const MODIFIER_MAP: Record<string, string> = {
			"?": "optional",
			"-": "hidden",
			"&": "reference",
			"*": "bakers_percentage",
		};
		obj.modifiers = item.modifiers.map((m: string) => MODIFIER_MAP[m] || m);
	}

	// CookwareAST.quantity is always a QuantityAST (mandatory, unlike
	// IngredientAST's union); the `item.type` check narrows `item`, but
	// `qtyNode` was captured before that, so it still needs its own check.
	// Two independent checks (not if/else-if): a cookware quantity explicitly
	// marked non-fixed (`fixed === false`) only ever clears the flag; an
	// ingredient's `@=` (`fixed === true`) only ever sets it — cookware never
	// takes the "set true" path here, matching the original branching.
	if (
		item.type === ASTNodeType.Cookware &&
		qtyNode &&
		qtyNode.type === ASTNodeType.Quantity &&
		qtyNode.fixed === false
	) {
		obj.fixed = false;
	}
	if (
		item.type !== ASTNodeType.Cookware &&
		qtyNode &&
		(qtyNode.type === ASTNodeType.Quantity ||
			qtyNode.type === ASTNodeType.CompoundQuantity) &&
		qtyNode.fixed === true
	) {
		obj.fixed = true;
	}

	if (qtyNode && qtyNode.type === ASTNodeType.TextQuantity) {
		obj.qty = qtyNode.value;
		obj.fixed = true;
	}

	if (item.alias) obj.alias = item.alias;
	if (item.preparation) obj.preparation = item.preparation;

	if (item.type !== ASTNodeType.Cookware && item.composite) {
		const comp: UsageComposite = { parent: item.composite.parent };
		if (item.composite.quantity) {
			const compQty = item.composite.quantity;
			if (compQty.type === ASTNodeType.CompoundQuantity) {
				const sum = readSum(compQty, item.loc);
				writeSum(comp, sum.terms, sum.problems.length > 0, "quantity");
			} else if (compQty.type !== ASTNodeType.RatioQuantity) {
				// A ratio on a parent is refused (`relativeNotSupported`): the
				// parent reads with no quantity.
				const minified = minifyQuantity(compQty);
				if (minified !== undefined) comp.quantity = minified;
				if (compQty.type === ASTNodeType.Quantity && compQty.unit)
					comp.unit = compQty.unit;
			}
			keepInvalidNumbers(comp, compQty);
		}
		if (item.composite.preparation)
			comp.preparation = item.composite.preparation;
		obj.composite = comp;
	}

	return obj;
};

/**
 * Recursively cleans a compiled output object by removing `null` and `undefined` properties.
 *
 * Retains empty arrays for structural core fields (`ingredients`, `cookware`, `steps`, `sections`, etc.)
 * to preserve a guaranteed API schema for consumers (avoiding undefined references),
 * while stripping other empty arrays to keep the JSON output lightweight and neat.
 */
// Recurses over an arbitrary JSON-shaped compiled-output tree — genuinely
// `unknown` at every level, not any one AST/Usage/section type.
export const cleanObject = (obj: unknown): unknown => {
	if (obj === null || obj === undefined) return undefined;
	if (Array.isArray(obj)) {
		const cleanedArr = obj
			.map(cleanObject)
			.filter((x) => x !== undefined && x !== null);
		return cleanedArr;
	}
	if (typeof obj === "object") {
		const res: Record<string, unknown> = {};
		for (const key in obj) {
			const val = (obj as Record<string, unknown>)[key];
			const cleanedVal = cleanObject(val);
			if (cleanedVal !== null && cleanedVal !== undefined) {
				if (Array.isArray(cleanedVal) && cleanedVal.length === 0) {
					const keepKeys = [
						"ingredients",
						"cookware",
						"steps",
						"sections",
						"shopping_list",
						"warnings",
						// Always present in the compiled output, even when empty.
						"miseEnPlace",
						"blocks",
						"days",
						// The task graph lists what each task waits for, nothing included.
						"tasks",
						"after",
					];
					if (!keepKeys.includes(key)) continue;
				}
				res[key] = cleanedVal;
			}
		}
		return res;
	}
	return obj;
};

/**
 * Converts a recipe time quantity AST (timer or active duration) into a unified number of minutes.
 *
 * Supports ranges (takes the average), simple numbers, and fractions, and performs
 * conversions from hours ('h') or seconds ('s') based on the resolved time unit.
 */
// Both real call sites (processRetroPlanning, the timer duration in
// processSections) construct this exact `{ value, unit }` wrapper — never a
// raw QuantityAST (with its own `.type`/`.value` nesting), so there is no
// separate "AST object" branch to handle.
interface TimeQuantity {
	value?: number | string | QuantityValueAST | null;
	unit?: string;
}

/**
 * The longest duration Gram plans with: 1000 years, in minutes. It is not a
 * judgement on recipes (a solera runs for decades): it is a technical bound.
 * Past about 10^9 days a duration stops being exact, and past 10^15 it comes
 * out as 0 minutes, `Infinity` or `NaN` — which is `null` in the compiled JSON.
 * A longer duration is capped here, and `compile()` raises
 * `DURATION_OUT_OF_RANGE` for it.
 */
export const MAX_DURATION_MINUTES = 1000 * 365 * 24 * 60;

/** The duration `qty` asks for, in minutes, before any capping. */
const rawMinutes = (qty: TimeQuantity | null | undefined): number => {
	if (!qty || qty.value === undefined || qty.value === null) return 0;

	let val: number | string | QuantityValueAST = qty.value;
	if (typeof val === "object") {
		if (val.type === "single" || val.type === "fraction") val = val.value;
		else if (val.type === "range") val = (val.range.min + val.range.max) / 2;
	}
	if (typeof val !== "number") return 0;

	const u = resolveTimeUnit(qty.unit || "");

	// Time conversions to minutes — factors owned by @gram-lang/i18n (Phase
	// 17), alongside the unit-name resolution above.
	const factor = TIME_TO_MINUTES[u];
	return factor !== undefined ? val * factor : val;
};

/** True when `qty` asks for more than `MAX_DURATION_MINUTES` (in either direction). */
export const isDurationTooLong = (
	qty: TimeQuantity | null | undefined,
): boolean => Math.abs(rawMinutes(qty)) > MAX_DURATION_MINUTES;

/**
 * The longest duration, expressed in `unit` (`min`, `h`, `d`…), for writing
 * the capped value back where a quantity is kept as written.
 */
export const maxDurationIn = (unit: string): number =>
	MAX_DURATION_MINUTES / (TIME_TO_MINUTES[resolveTimeUnit(unit)] ?? 1);

/** The shortest and longest duration `qty` allows, in minutes, each capped like `quantityToMinutes`. */
export const quantityToMinutesRange = (
	qty: TimeQuantity | null | undefined,
): { min: number; max: number } => {
	const val = qty?.value;
	if (val && typeof val === "object" && val.type === "range") {
		const { min, max } = val.range;
		const lo = quantityToMinutes({
			value: Math.min(min, max),
			unit: qty?.unit,
		});
		const hi = quantityToMinutes({
			value: Math.max(min, max),
			unit: qty?.unit,
		});
		return { min: lo, max: hi };
	}
	const minutes = quantityToMinutes(qty);
	return { min: minutes, max: minutes };
};

export const quantityToMinutes = (
	qty: TimeQuantity | null | undefined,
): number => {
	const minutes = rawMinutes(qty);
	if (Number.isNaN(minutes)) return 0;
	return Math.max(
		-MAX_DURATION_MINUTES,
		Math.min(MAX_DURATION_MINUTES, minutes),
	);
};

/**
 * Multiplies a compiled quantity value by a scale factor.
 * Handles plain numbers, single/range/fraction QuantityValueAST objects.
 * String quantities (TextQuantity) and undefined values are left unchanged.
 *
 * The arithmetic lives in `@gram-lang/i18n` (`scaleTermValue`, the quantity
 * model every amount goes through): rounded to 2 decimals, source text
 * (`text`, a fraction's `numerator`/`denominator`) dropped, a scaled fraction
 * turned into a single value. An overflow to a non-finite value throws
 * `InvalidFactorError` instead of serializing as JSON `null`.
 */
export const scaleQty = (qty: Usage["qty"], factor: number): Usage["qty"] => {
	if (factor === 1) return qty;
	if (!isTermValue(qty)) return qty;
	try {
		return scaleTermValue(qty, factor) as Usage["qty"];
	} catch (error) {
		if (error instanceof QuantityOverflowError) {
			throw new InvalidFactorError(factor, error.message);
		}
		throw error;
	}
};

/**
 * Rounds a mass/quantity value to 2 decimal places (see `round2` in
 * `@gram-lang/i18n`, where the rule is documented): re-exported here, where
 * kitchen, analyzer and renderer have always imported it from.
 */
export { round2, roundQuantity };

// Lives in the scheduler, which builds the timeline breakdowns with it.
export { addToBreakdown } from "@gram-lang/scheduler";

export const getNumericQty = (
	q: Usage["qty"] | null | undefined,
): number | null => {
	// A text (TextQuantity's cleaned string) or a RelativeQuantityAST /
	// TextQuantityAST is not a term value: only a number or a real
	// QuantityValueAST is. Kept as public API; kitchen itself reads amounts
	// through `termsOfUsage` / `numericTotal` (terms.ts).
	return isTermValue(q) ? termValueNumber(q) : null;
};
