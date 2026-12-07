import { normalizeUnit, termsTotal } from "@gram-lang/i18n/units";
import { slugify, scaleQty, round2, cleanObject } from "../utils";
import { kitchenConverter, resolveRatios } from "../ratio";
import { recomputeSchedule } from "../recompute";
import { generateShoppingList } from "../shopping";
import {
	isRefusedSum,
	scaleTermsChecked,
	shoppingAmount,
	scaleUsageTerms,
	termsOfParts,
	termsOfQuantity,
	termsOfUsage,
	writeSum,
} from "../terms";
import { partOfTerm } from "../parts";
import type { CompilationResult, Usage } from "../types";
import type { ShoppingListItem, CompositeItem } from "../shopping";
import {
	type ScaleRequest,
	type ScaleResolution,
	type UnitConverter,
	InvalidFactorError,
	IngredientNotFoundError,
	NestedOnlyTargetError,
	AlternativeTargetError,
	FixedIngredientError,
	RelativeTargetError,
	AmbiguousMultiUnitError,
	NonNumericTargetError,
	UnitMismatchError,
} from "./types";

// A shopping-list entry is one of 3 real shapes (see CompilationResult):
// a plain aggregated ingredient/cookware (ShoppingListItem), a composite
// sub-recipe parent (CompositeItem), or a Usage — the last one covers an
// alternative-ingredient group (`type: "alternative"`, `options: [...]`,
// pushed into the shopping list as a Usage in shopping.ts), since there is
// no dedicated "AlternativeGroup" type in this package (kitchen finding
// F-011/F-016: Usage.type is a real discriminant in practice, just not
// modeled as one yet).
type ShoppingListEntry = CompilationResult["shopping_list"][number];

function isPositiveFinite(n: number): boolean {
	return typeof n === "number" && Number.isFinite(n) && n > 0;
}

function findNestedParent(
	shoppingList: ShoppingListEntry[],
	id: string,
): string | undefined {
	for (const item of shoppingList) {
		// A parent's own direct use sits in its `usage` under its own id
		// ("Direct Use"): that is the parent itself, not a nested child.
		if (
			item &&
			item.type === "composite" &&
			"usage" in item &&
			item.id !== id
		) {
			const sub = item.usage.find((u) => u && u.id === id);
			if (sub) return item.id;
		}
	}
	return undefined;
}

/** Finds the sibling option ids if `id` is one option inside an alternative-ingredient group. */
function findAlternativeSiblings(
	shoppingList: ShoppingListEntry[],
	id: string,
): string[] | undefined {
	for (const item of shoppingList) {
		if (item && item.type === "alternative" && "options" in item) {
			const options = item.options ?? [];
			const usageOptions = options.filter(
				(o): o is Usage => typeof o === "object" && o !== null && "id" in o,
			);
			if (usageOptions.some((o) => o.id === id)) {
				return usageOptions.filter((o) => o.id !== id).map((o) => o.id);
			}
		}
	}
	return undefined;
}

// A composite (sub-recipe) parent's own total is a well-defined absolute
// quantity — same as any other aggregated ingredient — so it's a valid scale
// target. Only its *nested* children (see findNestedParent) and alternative
// groups (see findAlternativeSiblings) are excluded — a plain Usage only
// ever appears in the shopping list as an alternative-group container (see
// ShoppingListEntry's own comment), so excluding `type === "alternative"`
// also rules out Usage in practice; the type predicate makes that explicit.
function findStandardItem(
	shoppingList: ShoppingListEntry[],
	id: string,
): ShoppingListItem | CompositeItem | undefined {
	return shoppingList.find(
		(i): i is ShoppingListItem | CompositeItem =>
			!!i && i.type !== "alternative" && i.id === id,
	);
}

/**
 * Resolves a scaling request into a single multiplier. This is the one place
 * in the ecosystem that validates a `target` request against fixed (@=),
 * relative, nested-composite-child, alternative-group, and multi-unit
 * ingredients — every consumer (CLI, Playground, etc.) should go through this
 * instead of re-deriving these rules against the shopping list itself.
 */
export function resolveScaleFactor(
	compiled: CompilationResult | null,
	request: ScaleRequest,
	convertUnit?: UnitConverter,
): ScaleResolution {
	if (request.type === "factor") {
		if (!isPositiveFinite(request.value))
			throw new InvalidFactorError(request.value);
		return { factor: request.value, resolvedFrom: "factor" };
	}

	if (!isPositiveFinite(request.qty)) {
		throw new InvalidFactorError(
			request.qty,
			`Invalid target quantity "${request.qty}" for "${request.id}". Must be a positive number.`,
		);
	}

	const id = slugify(request.id);
	const shoppingList: ShoppingListEntry[] = compiled?.shopping_list ?? [];

	const siblings = findAlternativeSiblings(shoppingList, id);
	if (siblings) throw new AlternativeTargetError(id, siblings);

	const nestedParent = findNestedParent(shoppingList, id);
	if (nestedParent) throw new NestedOnlyTargetError(id, nestedParent);

	const item = findStandardItem(shoppingList, id);
	if (!item) {
		const available = shoppingList
			.filter((i) => i && i.type !== "alternative")
			.map((i) => i.id);
		throw new IngredientNotFoundError(id, available);
	}

	if (item.fixed) {
		throw new FixedIngredientError(
			id,
			typeof item.qty === "string" ? "text" : "protected",
		);
	}
	if (item.relative) throw new RelativeTargetError(id);
	if (item.multiUnit) throw new AmbiguousMultiUnitError(id);
	if (typeof item.qty !== "number") throw new NonNumericTargetError(id);
	if (item.qty === 0) {
		throw new InvalidFactorError(
			0,
			`"${id}" has a quantity of 0 and cannot be used as a scale reference.`,
		);
	}

	const itemUnit: string | null = item.unit || null;
	const requestedUnit = request.unit;
	const normItem = itemUnit ? normalizeUnit(itemUnit) : null;
	const normReq = requestedUnit ? normalizeUnit(requestedUnit) : null;

	let targetQtyInItemUnit = request.qty;
	let unitConverted = false;

	if (normReq !== normItem) {
		if (!requestedUnit || !itemUnit || !convertUnit) {
			throw new UnitMismatchError(id, requestedUnit, itemUnit);
		}
		const converted = convertUnit(request.qty, requestedUnit, itemUnit);
		if (converted === null)
			throw new UnitMismatchError(id, requestedUnit, itemUnit);
		targetQtyInItemUnit = converted;
		unitConverted = true;
	}

	const factor = targetQtyInItemUnit / item.qty;
	if (!isPositiveFinite(factor)) {
		throw new InvalidFactorError(
			factor,
			`Computed scale factor for "${id}" is invalid (${factor}).`,
		);
	}

	return { factor, resolvedFrom: "target", targetId: id, unitConverted };
}

/**
 * A shopping entry that keeps its terms (`parts`, #440): they scale term by
 * term, and its total is written again as a shopping entry stores it (a
 * range as its middle plus its bounds), never as a usage's sum.
 */
function scaleShoppingParts(
	item: ShoppingListItem,
	factor: number,
	scaled: WeakSet<object>,
): void {
	if (scaled.has(item) || item.fixed) return;
	scaled.add(item);
	const terms = scaleTermsChecked(termsOfParts(item.parts), factor);
	Object.assign(item, shoppingAmount(termsTotal(terms), item.unit ?? null));
	item.parts = terms.map(partOfTerm);
}

// Real call sites pass a Usage, a Partial<Usage> (a composite's `.usage`
// entries), or a StepToken (which includes plain strings — the `typeof
// item !== "object"` guard below already handles that case safely) — no
// single nominal type covers all of them, so this narrows once, at the
// runtime-verified "is an object" boundary, same pattern as
// formatElement's `element: unknown`.
function mutateUsage(
	item: unknown,
	factor: number,
	scaled: WeakSet<object>,
): void {
	if (!item || typeof item !== "object") return;
	if (scaled.has(item)) return; // already scaled — same Usage object is shared
	// between section.ingredients and its inline step token (see processIngredient
	// in processor.ts, which pushes and returns the same object); without this
	// guard it would be scaled twice (factor²) here.
	const usage = item as Partial<Usage>;
	if (usage.fixed) return; // @= modifier or TextQuantity — never scaled
	// A share or a ratio follows its target (resolved again by
	// `resolveRatios`): scaling its amount too would scale it twice, or
	// scale one whose target is `@=`.
	if (usage.formula) return;
	if (usage.parts?.length) {
		// A sum scales term by term, then its total (or, for several
		// families, its text) is written again. Read before anything else:
		// that text is no unit to keep.
		writeSum(
			usage,
			scaleTermsChecked(termsOfParts(usage.parts), factor),
			isRefusedSum(usage),
		);
	} else {
		// Text (`{une pincée}`) and relative (`{10%}`) quantities have no
		// terms: they are never scaled.
		const total = scaleUsageTerms(termsOfUsage(usage), factor);
		// A shopping entry keeps a range as its middle plus its bounds.
		if (total && "range" in usage) Object.assign(usage, shoppingAmount(total));
		else if (total) usage.qty = total.qty;
	}
	// A composite child's own record of how much of the parent it draws
	// (`@egg-yolks{2}<@eggs{3}` -> composite.quantity 3) is a separate field
	// from `.qty` — the shopping list's own aggregated composite total is
	// scaled independently, further down, but this per-section copy wasn't.
	const composite = usage.composite;
	if (composite?.parts?.length) {
		writeSum(
			composite,
			scaleTermsChecked(termsOfParts(composite.parts), factor),
			isRefusedSum({ ...composite, qty: composite.quantity }),
			"quantity",
		);
	} else if (composite) {
		const parentTotal = scaleUsageTerms(
			termsOfQuantity(composite.quantity, composite.unit),
			factor,
		);
		if (parentTotal) {
			composite.quantity = parentTotal.qty as typeof composite.quantity;
		}
	}
	scaled.add(item);
}

// An alternative-ingredient group (`type: "alternative"`) has no `.qty` of
// its own — only its `.options[]` do — so `mutateUsage` alone is a silent
// no-op on it. Every call site that walks a mix of plain Usages and
// alternative groups (shopping_list, section.ingredients, step content) needs
// this instead of a bare `mutateUsage`, or the group's options only get
// scaled when they happen to still be the very same object reference the
// shopping_list loop already reached (true only pre-cleanObject, inside
// compile() — never true for `applyScale(compile(ast), f)` called on an
// already-finished, already-cleaned CompilationResult, which is the
// documented "live scale slider" use case this function exists for).
function mutateUsageOrAlternative(
	item: unknown,
	factor: number,
	scaled: WeakSet<object>,
): void {
	if (!item || typeof item !== "object") return;
	const usage = item as Partial<Usage>;
	if (usage.type === "alternative" && Array.isArray(usage.options)) {
		for (const opt of usage.options) mutateUsage(opt, factor, scaled);
		return;
	}
	mutateUsage(item, factor, scaled);
}

/**
 * Applies a resolved factor to a CompilationResult. Pure: the input is never
 * mutated (via structuredClone), so callers can safely re-apply different
 * factors to the same original result — e.g. a live scale slider — without
 * ever compounding onto a previous scale or leaking scratch state into the
 * input AST's shared objects (like `meta`).
 */
export function applyScale(
	result: CompilationResult,
	factor: number,
): CompilationResult {
	if (factor === 1) return result;

	const cloned = structuredClone(result);
	const basePortions = result.meta?.portions;
	// structuredClone preserves shared references (e.g. a section ingredient's
	// Usage object is the very same object as its inline step token) — track
	// what's already been scaled so a shared object is never scaled twice.
	const scaled = new WeakSet<object>();

	// Frontmatter values (Meta) are always string | string[] — see parser
	// finding I3(3) — never a genuine `number`, so scaling only ever applies
	// to the string form (e.g. `portions: "4"`).
	if (cloned.meta && typeof basePortions === "string") {
		const num = parseFloat(basePortions);
		if (!Number.isNaN(num)) cloned.meta.portions = String(round2(num * factor));
	}

	// A recipe with no ratio scales exactly as before. One with a ratio has
	// its ratios resolved again on the scaled targets, its shopping list
	// built again from the scaled sections (so a fixed and a ratio usage of
	// one ingredient merge as at compile time), and, when a proportional time
	// changed, its schedule laid out again.
	const withRatios = hasRatios(cloned);

	for (const item of withRatios ? [] : (cloned.shopping_list ?? [])) {
		if (!item || typeof item !== "object") continue;
		if (item.type === "alternative" && "options" in item) {
			for (const opt of item.options ?? []) mutateUsage(opt, factor, scaled);
		} else if (item.type === "composite" && "usage" in item) {
			// This used to scale the composite parent's total by hand
			// (`item.qty * factor`), bypassing
			// scaleQty's rounding, overflow check, and text/numerator/denominator
			// reset — the exact same treatment every other quantity here gets.
			if (typeof item.qty === "number") {
				// scaleQty(number, ...) always returns a number — its broader
				// Usage["qty"] return type only matters for the AST-object inputs.
				item.qty = scaleQty(item.qty, factor) as number;
			}
			for (const u of item.usage ?? []) mutateUsage(u, factor, scaled);
		} else if ((item as ShoppingListItem).parts?.length) {
			scaleShoppingParts(item as ShoppingListItem, factor, scaled);
		} else {
			mutateUsage(item, factor, scaled);
		}
	}

	// Cookware was never scaled explicitly here — it only happened to work
	// when applyScale ran *inside* compile()
	// (before cleanObject destroys the shared references between
	// result.cookware / section.cookware / the step's inline token), so
	// `applyScale(compile(ast), f)` silently left cookware unscaled while
	// `compile(ast, { scaleFactor: f })` didn't. `fixed:false` set on cookware
	// by createCleanUsage means it's meant to be scalable like any ingredient.
	// mutateUsage's WeakSet guard makes this safe to call again on an object
	// already scaled via the step-token pass below, whether or not the two
	// are still the same shared reference.
	for (const cw of cloned.cookware ?? []) mutateUsage(cw, factor, scaled);

	for (const section of cloned.sections ?? []) {
		for (const ing of section.ingredients ?? [])
			mutateUsageOrAlternative(ing, factor, scaled);
		for (const cw of section.cookware ?? []) mutateUsage(cw, factor, scaled);
		for (const stepItem of section.steps ?? []) {
			if (!stepItem || stepItem.type === "comment") continue;
			for (const token of stepItem.content ?? []) {
				if (!token || typeof token !== "object") continue;
				// Ingredient usage tokens have an 'id' and no token-type discriminator,
				// except an alternative group, which has both an 'id' ("alternative")
				// and a 'type' — handled by mutateUsageOrAlternative below — and a
				// reference to an intermediate (`&dough{100g}`, `type: "reference"`),
				// whose quantity scales like any other.
				const type = (token as Partial<Usage>).type;
				if (
					"id" in token &&
					(type === undefined || type === "alternative" || type === "reference")
				)
					mutateUsageOrAlternative(token, factor, scaled);
			}
		}
	}

	if (withRatios) {
		const { timersChanged } = resolveRatios(
			cloned.sections,
			kitchenConverter(),
			{ mode: "kitchen" },
		);
		cloned.shopping_list = cleanObject(
			generateShoppingList(cloned.sections, {
				ingredients: new Map(Object.entries(cloned.registry.ingredients)),
				cookware: new Map(),
				warnings: [],
			}),
		) as CompilationResult["shopping_list"];
		if (timersChanged) recomputeSchedule(cloned);
	}

	cloned.scaleFactor = (result.scaleFactor ?? 1) * factor;

	return cloned;
}

/** True when a ratio is written anywhere: an ingredient, a reference, a timer. */
function hasRatios(result: CompilationResult): boolean {
	const isRatio = (token: unknown): boolean => {
		if (!token || typeof token !== "object") return false;
		const t = token as Partial<Usage> & { ratio?: unknown };
		if (t.ratio !== undefined) return true;
		if (t.formula && "ratio" in t.formula) return true;
		return (t.options ?? []).some(isRatio);
	};
	return result.sections.some(
		(sec) =>
			sec.ingredients.some(isRatio) ||
			sec.steps.some(
				(step) => step.type === "step" && step.content.some(isRatio),
			),
	);
}
