import { mergeModifiers } from "./modifiers";
import { slugify } from "./utils";
import {
	formulaText,
	separatorOf,
	shareText,
	writeValue,
} from "./formula-text";

export { formulaText } from "./formula-text";
import {
	numericTotal,
	shoppingAmount,
	termsOfComposite,
	termsOfUsage,
	type QuantityPart,
	writeSum,
} from "./terms";
import { shoppingParts } from "./parts";
import { detectCycles } from "./graph";
import { ASTNodeType } from "@gram-lang/parser";
import {
	groupTerms,
	ladderOf,
	mergeKey,
	normalizeUnit,
	type Term,
	type TermsTotal,
	termsTotal,
	termValueNumber,
} from "@gram-lang/i18n/units";
import type {
	ConversionMethod,
	ProcessedSection,
	Registry,
	Usage,
} from "./types";
import type { CompilerOptions } from "./core";
import { isPurchasableReference } from "./registry";
import { usageIdOf } from "./usage-id";

export interface ShoppingListItem {
	// Never actually set at construction — a plain aggregated ingredient has
	// no discriminant — but declared so code that checks `.type` uniformly
	// across every shopping-list entry shape (scale/engine.ts,
	// renderer's isAlternativeGroup/isCompositeItem) doesn't need a cast.
	type?: string;
	id: string;
	name?: string;
	/** The total; for a range, its middle (the bounds are in `range`). */
	qty?: number;
	/**
	 * The bounds of a total with a range in it, added up by their bounds
	 * (`2-3 g` and `200 g` give `202-203 g`, `qty` 202.5). Since 1.5.0.
	 */
	range?: { min: number; max: number };
	unit?: string | null;
	variable_entries?: string[];
	fixed?: boolean;
	relative?: boolean;
	multiUnit?: boolean;
	modifiers?: string[];
	/**
	 * The terms of a total made of several, added up unit by unit, as the
	 * author wrote them (`1 cup + 2 tbsp` next to `qty` 18 `tbsp`). Absent
	 * when the total is a single term. Since 1.7.0.
	 */
	parts?: QuantityPart[];
	/**
	 * @deprecated Since 1.7.0, will be removed in 2.0.0. Never set. (Ref: api-shopping-item-working-fields)
	 * @hidden Never in the JSON: left out of the JSON Schema.
	 */
	// @remove-in: 2.0.0 [api-shopping-item-working-fields]
	otherUnits?: Record<string, number>;
	/**
	 * @deprecated Since 1.7.0, will be removed in 2.0.0. Never set on a built entry: read `variable_entries`. (Ref: api-shopping-item-working-fields)
	 * @hidden Never in the JSON: left out of the JSON Schema.
	 */
	// @remove-in: 2.0.0 [api-shopping-item-working-fields]
	variableParts?: string[];
	/**
	 * The `usageId` of every mention this entry gathers. Since 1.7.0.
	 */
	usageIds?: string[];
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Read `usageIds` instead (same value). (Ref: json-internal-usage-ids) */
	// @remove-in: 2.0.0 [json-internal-usage-ids]
	_usageIds?: string[];
	/**
	 * @deprecated Since 1.7.0, will be removed in 2.0.0. Never set on a built entry: read `fixed`. (Ref: api-shopping-item-working-fields)
	 * @hidden Never in the JSON: left out of the JSON Schema.
	 */
	// @remove-in: 2.0.0 [api-shopping-item-working-fields]
	allFixed?: boolean;
	/**
	 * @deprecated Since 1.7.0, will be removed in 2.0.0. Never set on a built entry: read `relative`. (Ref: api-shopping-item-working-fields)
	 * @hidden Never in the JSON: left out of the JSON Schema.
	 */
	// @remove-in: 2.0.0 [api-shopping-item-working-fields]
	isRelative?: boolean;
	/**
	 * @deprecated Since 1.7.0, will be removed in 2.0.0. Never set: read `modifiers`. (Ref: api-shopping-item-working-fields)
	 * @hidden Never in the JSON: left out of the JSON Schema.
	 */
	// @remove-in: 2.0.0 [api-shopping-item-working-fields]
	modifierSet?: Set<string>;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedShoppingListItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	normalizedMass?: number;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedShoppingListItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	conversionMethod?: ConversionMethod;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedShoppingListItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	isEstimate?: boolean;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedShoppingListItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	purchasingMass?: number;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedShoppingListItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	bakersPercentage?: number;
}

export interface CompositeItem {
	type: "composite";
	id: string;
	// Absent while accumulating (built by generateShoppingList's step 5/6
	// below); always set by the time this leaves generateShoppingList.
	name?: string;
	qty: number; // calculated max parent qty, in `unit`
	usage: Partial<Usage>[];
	/** The unit of `qty`, when the parent is drawn in one (absent: pieces). Since 1.5.2. */
	unit?: string | null;
	/**
	 * Set when the parent is used in several units that do not add up
	 * (`100 g` and `2`): one composite entry per unit, each with the children
	 * drawn in that unit, like a plain ingredient's entries. Since 1.5.2.
	 */
	multiUnit?: boolean;
	// Never actually set on a composite — always undefined — but declared so
	// `scale/engine.ts`'s uniform "is this shopping-list entry scalable?"
	// checks (shared with ShoppingListItem/Usage) can read them without a cast.
	fixed?: boolean;
	relative?: boolean;
	modifiers?: string[];
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedCompositeItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	normalizedMass?: number;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedCompositeItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	conversionMethod?: ConversionMethod;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedCompositeItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	isEstimate?: boolean;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedCompositeItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	purchasingMass?: number;
	/** @deprecated Since 1.7.0, will be removed in 2.0.0. Set by analyze(): read it on the analyzer's types (AnalyzedCompositeItem). (Ref: api-analyzed-fields-on-kitchen-types) */
	// @remove-in: 2.0.0 [api-analyzed-fields-on-kitchen-types]
	bakersPercentage?: number;
}

/** What a shopping entry with a usage in a cycle of formulas says. */
const CIRCULAR_MARKER = "⚠️ Circular Ref.";

/**
 * Format raw quantity AST nodes (fractions, ranges, variables, relative quantities)
 * into human-readable strings for display in the shopping list.
 */
function formatQuantity(q: Usage["qty"]): string | number {
	if (!q) return "";
	if (typeof q === "number" || typeof q === "string") return q;

	// Handle objects
	if (q.type === "single") return q.value;
	// Written from the values read, the author's separator kept: the
	// formatter rewrites the source spelling (#225).
	if (q.type === "range" || q.type === "fraction") {
		return writeValue(q, separatorOf(q.text));
	}
	if (q.type === ASTNodeType.RelativeQuantity) {
		return shareText(q.percent, q.text, q.target);
	}
	if (q.type === ASTNodeType.RatioQuantity) return q.raw;

	return JSON.stringify(q);
}

/**
 * What a usage with no number adds to its shopping entry, as written: a
 * share or a ratio whose target was not found (`(10% of flour ❓)`), an
 * amount Gram does not count (a percentage, a ratio still waiting for its
 * target), or a quantity in words (`{une pincée}`, `{to taste}`, bought as
 * written). The analyzer writes an entry's `variable_entries` again with it
 * once it has resolved what it could.
 */
export function variablePartsOf(item: Usage): string[] {
	// isGhost is only ever set on a formula: a target not found.
	if (item.formula?.isGhost === true) {
		return [`(${formulaText(item.formula)} ❓)`];
	}
	// A share or a ratio still waiting: written from its values (#225).
	if (
		item.formula &&
		typeof item.qty === "object" &&
		item.qty !== null &&
		(item.qty.type === ASTNodeType.RelativeQuantity ||
			item.qty.type === ASTNodeType.RatioQuantity)
	) {
		return [formulaText(item.formula)];
	}
	const unit = item.unit || "";
	if (item.qty) {
		const uStr = unit ? ` ${unit}` : "";
		return [`${formatQuantity(item.qty)}${uStr}`];
	}
	// A quantity in words: no number, so the whole text is its unit.
	if (unit && !item.parts?.length) return [unit];
	return [];
}

/** Why a mention adds no number to its shopping entry. */
export type UnaggregatedReason = "text" | "unresolved" | "circular";

/**
 * What a composite entry gathers, in the order of its `usage`: the mentions
 * behind each line, what a child draws on the parent, and whether that draw
 * is the implicit piece (`<@lemon`).
 */
export interface CompositeUsageTrace {
	usageIds: string[];
	direct?: true;
	draw?: TermsTotal | null;
	implicit?: true;
}

/**
 * What the shopping list knows and the format 1 JSON never wrote, kept for
 * the format 2 projection (`./format2`). Internal: not exported from the
 * package.
 */
export interface ShoppingTrace {
	unaggregated: Map<
		ShoppingListItem,
		{ usageId: string; reason: UnaggregatedReason }[]
	>;
	composites: Map<CompositeItem, CompositeUsageTrace[]>;
}

/**
 * Working accumulator for a composite parent while `generateShoppingList` is
 * still folding sub-ingredient usages into it — kept separate from
 * `CompositeItem` so that type never has to carry build-only state (it used
 * to, as optional `_`-prefixed fields cleared before the item left this
 * function).
 */
interface CompositeAccumulator {
	id: string;
	// What each child draws on the parent, as terms: they only ever hold one
	// unit, or one ladder (the accumulator's own), so they add up.
	subTerms: Map<string, Term[]>;
	usageAccumulator: Map<string, Partial<Usage>>;
	// The mentions behind each `usageAccumulator` line, by the same key.
	usageIdsByKey: Map<string, string[]>;
	// The children whose every draw is the implicit piece (`<@lemon`).
	implicitChildren: Map<string, boolean>;
	// Direct (non-composite) usage of the parent ingredient itself (e.g. "3
	// eggs, 2 used as yolks"), in this accumulator's unit — set once the
	// parent's own standardList entries are folded in.
	directTerms: Term[];
}

/**
 * What `generateShoppingList` adds up for one plain entry, by ingredient and
 * ladder, before `standardItem` builds the entry itself. Its working fields
 * never reach the list.
 */
interface ShoppingAccumulator {
	id: string;
	name?: string;
	unit: string;
	usageIds: string[];
	modifiers?: string[];
	// Quantities that add up to no number (`{une pincée}`), as written.
	variableParts: string[];
	// Every contributing usage is protected (`@=` or a quantity in words).
	allFixed?: boolean;
	// At least one contributing usage comes from a formula.
	isRelative?: boolean;
	// The mentions that add no number, and why (format 2 only).
	unaggregated: { usageId: string; reason: UnaggregatedReason }[];
}

function newCompositeAccumulator(id: string): CompositeAccumulator {
	return {
		id,
		subTerms: new Map(),
		usageAccumulator: new Map(),
		usageIdsByKey: new Map(),
		implicitChildren: new Map(),
		directTerms: [],
	};
}

/**
 * How much `terms` weigh within their unit or ladder, to compare two draws
 * on one parent: their total, counted in the ladder's smallest step.
 */
function drawWeight(terms: Term[]): number {
	const total = termsTotal(terms);
	if (!total) return 0;
	return (termValueNumber(total.qty) ?? 0) * (ladderOf(total.unit)?.size ?? 1);
}

/**
 * A usage as the shopping list adds it up: itself, or, for a sum over
 * several ladders (`{1 cup + 20 g}`, `{1 cup + 10 ml}`), one copy per ladder,
 * each holding the terms of that ladder and what they amount to, as if they
 * had been written apart.
 */
function byLadder(item: Usage): Usage[] {
	const groups = groupTerms(termsOfUsage(item), "ladder");
	if (groups.length <= 1) return [item];
	return groups.map((terms) => writeSum({ ...item }, terms));
}

/**
 * Main entry point for shopping list generation.
 * Iterates through all compiled sections and merges identical ingredients by ID,
 * aggregates compatible quantities, handles composite/parent sub-recipes, and flags circular references.
 */
export function generateShoppingList(
	sections: ProcessedSection[],
	registry: Registry,
	_options?: CompilerOptions,
	trace?: ShoppingTrace,
): (ShoppingListItem | CompositeItem | Usage)[] {
	const listMap = new Map<string, ShoppingAccumulator>();
	// The `listMap` key each built standard entry comes from.
	const keyOfStandard = new Map<ShoppingListItem, string>();
	// The terms each entry of `listMap` adds up, by the same key: one ladder
	// (`cup` and `tbsp`), or one unit on no ladder (its spellings merged), so
	// they always amount to a single number.
	const termsByKey = new Map<string, Term[]>();
	// One accumulator per composite parent and per unit (one ladder: `g` and
	// `kg` together): amounts of a parent only add up within one unit, so
	// `100 g` and `2` of butter stay two entries, like any other ingredient.
	const compositeMap = new Map<string, Map<string, CompositeAccumulator>>();
	const alternatives: Usage[] = [];
	// The usages whose share of a composite parent is already counted.
	const sharedParent = new Set<string>();

	const circularIds = detectCycles(sections);

	sections.forEach((sec) => {
		sec.ingredients.forEach((item) => {
			if (item.type === "alternative") {
				alternatives.push(item);
				return;
			}

			if (circularIds.has(item.id)) {
				item.isCircular = true;
			}

			if (!isPurchasableReference(item.type, registry.ingredients.get(item.id)))
				return;

			// A sum over several ladders (`{1 cup + 20 g}`) is bought as one
			// amount per ladder, as if they had been written apart.
			byLadder(item).forEach(addToList);
		});
	});

	function compositeGroup(
		parentId: string,
		unitKey: string,
	): CompositeAccumulator {
		let groups = compositeMap.get(parentId);
		if (!groups) {
			groups = new Map();
			compositeMap.set(parentId, groups);
		}
		let comp = groups.get(unitKey);
		if (!comp) {
			comp = newCompositeAccumulator(parentId);
			groups.set(unitKey, comp);
		}
		return comp;
	}

	function addToList(item: Usage) {
		if (item.composite) {
			const parentId = slugify(item.composite.parent);

			// What the child draws on its parent: one piece unless a number
			// is written (`<@citron`, `<@beurre{une noix}`).
			let draw: Term[] = [{ value: 1, unit: null }];
			let implicit = true;
			if (item.composite?.quantity || item.composite?.parts) {
				const terms = termsOfComposite(item.composite);
				if (numericTotal(terms) !== null) {
					draw = terms;
					implicit = false;
				}
			}
			const drawUnit = termsTotal(draw)?.unit ?? null;
			const comp = compositeGroup(parentId, mergeKey(drawUnit, "ladder"));

			const subId = item.id;
			// A child split by ladder (`byLadder`) draws on its parent once.
			const usageId = usageIdOf(item);
			if (!usageId || !sharedParent.has(usageId)) {
				if (usageId) sharedParent.add(usageId);
				const drawn = comp.subTerms.get(subId);
				if (drawn) drawn.push(...draw);
				else comp.subTerms.set(subId, [...draw]);
				comp.implicitChildren.set(
					subId,
					implicit && (comp.implicitChildren.get(subId) ?? true),
				);
			}

			// Spellings of one unit (`cup` / `cups`, `c.à.s` / `tbsp`) share an
			// entry, shown with the first spelling met.
			const uKey = `${subId}::${normalizeUnit(item.unit)}`;

			if (!comp.usageAccumulator.has(uKey)) {
				comp.usageAccumulator.set(uKey, {
					id: subId,
					unit: item.unit,
					// Left undefined (not 0) until a measured usage is seen, so a
					// composite child written bare (e.g. `@jus<@citron{1/2}`, no
					// quantity of its own) doesn't display as "(0)" — it stays
					// unmeasured, like any other bare ingredient.
					qty: undefined,
					alias: item.alias,
				});
			}
			const uEntry = comp.usageAccumulator.get(uKey)!;
			const ids = comp.usageIdsByKey.get(uKey) ?? [];
			if (usageId && !ids.includes(usageId)) ids.push(usageId);
			comp.usageIdsByKey.set(uKey, ids);

			const numQ = numericTotal(termsOfUsage(item));
			if (numQ !== null) {
				uEntry.qty = (typeof uEntry.qty === "number" ? uEntry.qty : 0) + numQ;
			}
			return;
		}

		const id = item.id;

		const unit = item.unit || "";
		const isGhost = item.formula?.isGhost === true;
		// The usage's terms, kept only when they amount to a number: a
		// ghost formula has none to add, and a term without a number goes
		// to the variable parts below, as written.
		const terms = isGhost ? [] : termsOfUsage(item);
		const numericQty = numericTotal(terms);

		// Group by ID AND ladder (and ghost status): the units of one ladder
		// (`cup` and `tbsp`, `g` and `kg`) add up in one entry, in the
		// smallest unit written; a unit on no ladder groups with its own
		// spellings only (`gousse` and `gousses` stay apart). Two systems
		// (`cup` and `ml`) or two families keep an entry each (`multiUnit`).
		const key = `${id}::${mergeKey(unit || null, "ladder")}::${isGhost ? "ghost" : "real"}`;

		const firstMention = !listMap.has(key);
		if (firstMention) {
			const name = registry.ingredients.get(id)?.name || item.name;

			listMap.set(key, {
				id: id,
				name: name,
				unit: unit,
				variableParts: [],
				usageIds: [],
				unaggregated: [],
			});
		}

		const existing = listMap.get(key)!;
		const usageId = usageIdOf(item);
		if (usageId) {
			existing.usageIds.push(usageId);
		}

		// Track whether every contributing usage is protected (@= or a
		// TextQuantity like "a pinch"), and whether any is a relative
		// (formula-derived) quantity — both disqualify this ingredient
		// as a --scale reference target (see @gram-lang/kitchen's ScaleEngine).
		existing.allFixed = item.fixed ? (existing.allFixed ?? true) : false;
		if (item.formula) existing.isRelative = true;
		// Propagate modifiers (e.g. the `*` baker's-percentage reference marker)
		// so consumers reading the shopping list — not just per-usage AST nodes —
		// can find it too; `optional` only when every mention is (#439).
		existing.modifiers = mergeModifiers(
			existing.modifiers,
			item.modifiers,
			firstMention,
		);

		if (!isGhost && numericQty !== null) {
			const entryTerms = termsByKey.get(key);
			if (entryTerms) entryTerms.push(...terms);
			else termsByKey.set(key, [...terms]);
		} else {
			const parts = variablePartsOf(item);
			existing.variableParts.push(...parts);
			// A mention left out of the total, and why (format 2 only): a
			// counted mention in a cycle is not one.
			const circular = !isGhost && item.isCircular === true;
			if (usageId && (parts.length > 0 || circular))
				existing.unaggregated.push({
					usageId,
					reason: circular ? "circular" : item.formula ? "unresolved" : "text",
				});
		}
		// Said once per entry, however many of its usages are in the cycle.
		if (
			!isGhost &&
			item.isCircular &&
			!existing.variableParts.includes(CIRCULAR_MARKER)
		) {
			existing.variableParts.push(CIRCULAR_MARKER);
		}
	}

	const standardList = [...listMap.entries()].map(([key, item]) => {
		const res = standardItem(key, item);
		keyOfStandard.set(res, key);
		return res;
	});

	function standardItem(
		key: string,
		item: ShoppingAccumulator,
	): ShoppingListItem {
		const res: ShoppingListItem = {
			id: item.id,
			name: item.name,
		};
		if (item.usageIds.length > 0) {
			res._usageIds = [...item.usageIds]; // @remove-in: 2.0.0 [json-internal-usage-ids]
			res.usageIds = item.usageIds;
		}
		if (item.allFixed) res.fixed = true;
		if (item.isRelative) res.relative = true;
		if (item.modifiers) res.modifiers = item.modifiers;

		const terms = termsByKey.get(key);
		if (terms) {
			Object.assign(res, shoppingAmount(termsTotal(terms), item.unit || null));
			const parts = shoppingParts(terms);
			if (parts) res.parts = parts;
		}

		if (item.variableParts.length > 0) {
			res.variable_entries = [...item.variableParts];
		}
		if (trace && item.unaggregated.length > 0)
			trace.unaggregated.set(res, item.unaggregated);

		return res;
	}

	// Flag ingredients split across incompatible units (e.g. 500g here, 2 cups
	// elsewhere): since the grouping key above already includes the unit, each
	// unit produces its own separate entry with the same `id` — so ambiguity
	// has to be detected *across* entries, not within one.
	const unitsById = new Map<string, Set<string | null>>();
	standardList.forEach((item) => {
		if (!unitsById.has(item.id)) unitsById.set(item.id, new Set());
		unitsById.get(item.id)!.add(item.unit ?? null);
	});
	standardList.forEach((item) => {
		if ((unitsById.get(item.id)?.size ?? 0) > 1) item.multiUnit = true;
	});

	const finalStandardList: ShoppingListItem[] = [];

	standardList.forEach((stdItem) => {
		if (compositeMap.has(stdItem.id)) {
			// The parent's own use joins the draws in its unit, or opens an
			// entry of its own when none is drawn in that unit: one per unit,
			// never one overwriting another.
			const key = keyOfStandard.get(stdItem) as string;
			const unit = listMap.get(key)?.unit || null;
			const comp = compositeGroup(stdItem.id, mergeKey(unit, "ladder"));
			comp.usageIdsByKey.set(`__direct_${key}`, stdItem.usageIds ?? []);
			comp.usageAccumulator.set(`__direct_${key}`, {
				id: stdItem.id,
				alias: "Direct Use",
				qty: stdItem.qty,
				unit: stdItem.unit,
			});
			comp.directTerms.push(...(termsByKey.get(key) ?? []));
		} else {
			finalStandardList.push(stdItem);
		}
	});

	const compositeList: CompositeItem[] = [...compositeMap.values()].flatMap(
		(groups) =>
			[...groups.values()].map((c) => {
				// The MAX rule: the largest draw of any child, plus the
				// parent's direct use, all in one unit.
				let maxDraw: Term[] = [];
				let maxWeight = 0;
				for (const terms of c.subTerms.values()) {
					const weight = drawWeight(terms);
					if (weight > maxWeight) {
						maxWeight = weight;
						maxDraw = terms;
					}
				}
				const amount = shoppingAmount(
					termsTotal([...maxDraw, ...c.directTerms]),
				);

				const composite: CompositeItem = {
					type: "composite",
					id: c.id,
					name: registry.ingredients.get(c.id)?.name || c.id,
					qty: amount.qty,
					usage: [...c.usageAccumulator.values()],
				};
				if (amount.unit) composite.unit = amount.unit;
				if (groups.size > 1) composite.multiUnit = true;
				trace?.composites.set(
					composite,
					[...c.usageAccumulator.entries()].map(([key, usage]) => {
						const usageIds = c.usageIdsByKey.get(key) ?? [];
						if (key.startsWith("__direct_")) return { usageIds, direct: true };
						const subId = usage.id as string;
						const line: CompositeUsageTrace = {
							usageIds,
							draw: termsTotal(c.subTerms.get(subId) ?? []),
						};
						if (c.implicitChildren.get(subId)) line.implicit = true;
						return line;
					}),
				);
				return composite;
			}),
	);

	return [...finalStandardList, ...compositeList, ...alternatives];
}
