/**
 * The projection of a compiled recipe (format 1, `CompilationResult`) into
 * format 2 (`Compiled2`): a pure function of the one internal result, never
 * a second compilation. Each key is written on purpose, defaults left out:
 * no `cleanObject`.
 *
 * Skeleton (1.8, step 4): root, meta, registry, sections and their tokens,
 * shopping list, cookware, tasks and schedule, warnings.
 */
import type { QuantityValueAST } from "@gram-lang/parser";
import type { TermsTotal } from "@gram-lang/i18n/units";
import {
	layout,
	type MiseEnPlaceItem,
	type Schedule,
	type ScheduleBlock,
	type Task,
	type TaskDuration,
} from "@gram-lang/scheduler";
import { spaceAfterElement } from "../spacing";
import { analyzeMiseEnPlace } from "../mise-en-place";
import { recipeCookwareGroups } from "../core";
import {
	type CompositeItem,
	generateShoppingList,
	type ShoppingListItem,
	type ShoppingTrace,
} from "../shopping";
import type { InvalidPart, QuantityPart } from "../terms";
import type {
	CompilationResult,
	ProcessedSection,
	Registry,
	ProcessedStepItem,
	ProcessedTemperature,
	ProcessedTimer,
	RatioSpec,
	RetroPlanning,
	StepToken,
	Usage,
} from "../types";
import { stepTiming } from "../step-timing";
import { taskIds } from "../task-graph";
import { tokenKind } from "../token-kind";
import { quantityToMinutesRange, slugify } from "../utils";
import { DISPLAY_UNIT } from "../durations";
import { parseDuration } from "@gram-lang/i18n/units";
import { usageIdOf } from "../usage-id";
import { readFrontmatterCount, readFrontmatterDensities } from "../frontmatter";
import type { Warning } from "../warnings";
import type {
	Amount2,
	AtomicAmount2,
	CompositeChild2,
	CompositeRef2,
	CompoundPart2,
	Compiled2,
	CookwareEntry2,
	CookwareItem2,
	CookwareToken2,
	Formula2,
	FormulaStatus2,
	PrepItem2,
	Schedule2,
	ScheduleBlock2,
	Task2,
	TaskDuration2,
	IngredientDef2,
	IngredientToken2,
	Meta2,
	Registry2,
	RetroPlanning2,
	Section2,
	ShoppingComposite2,
	ShoppingEntry2,
	ShoppingItem2,
	StepContent2,
	StepItem2,
	StepToken2,
	TemperatureToken2,
	TimerToken2,
	Value2,
	Warning2,
} from "./types";

// --- Amounts ---------------------------------------------------------------

type TermValue = number | QuantityValueAST;

function isQuantityValue(value: unknown): value is QuantityValueAST {
	if (typeof value !== "object" || value === null) return false;
	const type = (value as { type?: unknown }).type;
	return type === "single" || type === "fraction" || type === "range";
}

function atomic(
	value: TermValue,
	unit: string | null | undefined,
): AtomicAmount2 {
	const u = unit ? { unit } : {};
	if (typeof value === "number") return { kind: "single", value, ...u };
	switch (value.type) {
		case "single":
			return { kind: "single", value: value.value, ...u };
		case "fraction":
			return {
				kind: "fraction",
				num: value.numerator,
				den: value.denominator,
				value: value.value,
				...u,
			};
		case "range":
			return {
				kind: "range",
				min: value.range.min,
				max: value.range.max,
				...u,
			};
	}
}

/** A refused number as written, with its unit (`1/0 g`): spacing normalized. */
function writtenRefused(
	number: string,
	unit: string | null | undefined,
): string {
	return unit ? `${number} ${unit}` : number;
}

/**
 * The amount of a mention, or of a composite child's draw on its parent.
 * `qty` holding a pending percentage or ratio (an AST node) has no amount
 * yet: `analyze` adds it when it resolves the formula. A number Gram refused
 * (`{1/0 g}`, format 1 `invalidNumber`) is kept as written, as text (RFC
 * 4.4); a refused term of a sum goes back in its written place, and the sum
 * then has no `total`.
 */
function amountOf(holder: {
	qty?: unknown;
	quantity?: unknown;
	unit?: string | null;
	parts?: QuantityPart[];
	invalidNumber?: string;
	invalidParts?: InvalidPart[];
}): Amount2 | undefined {
	const qty = holder.qty ?? holder.quantity;
	if (holder.invalidNumber !== undefined)
		return {
			kind: "text",
			text: writtenRefused(holder.invalidNumber, holder.unit),
		};
	const refused = holder.invalidParts ?? [];
	if ((holder.parts && holder.parts.length > 0) || refused.length > 0) {
		const valid: CompoundPart2[] = (holder.parts ?? []).map((part) => ({
			amount: atomic(part.qty, part.unit),
			...(part.minus ? { minus: true as const } : {}),
		}));
		const parts: CompoundPart2[] = [];
		const count = valid.length + refused.length;
		for (let at = 0, next = 0; at < count; at++) {
			const r = refused.find((p) => p.at === at);
			const part = r
				? {
						amount: {
							kind: "text" as const,
							text: writtenRefused(r.invalidNumber, r.unit),
						},
						...(r.minus ? { minus: true as const } : {}),
					}
				: valid[next++];
			if (part) parts.push(part);
		}
		const total =
			refused.length === 0 && (typeof qty === "number" || isQuantityValue(qty))
				? atomic(qty, holder.unit)
				: undefined;
		return { kind: "compound", parts, ...(total ? { total } : {}) };
	}
	if (typeof qty === "number" || isQuantityValue(qty))
		return atomic(qty, holder.unit);
	if (typeof qty === "string") return { kind: "text", text: qty };
	// Open point (RFC v0.3): a unit with no number (`@salt{pinch}`) has no
	// atomic form; kept as text until the RFC settles it.
	if (qty === undefined && holder.unit)
		return { kind: "text", text: holder.unit };
	return undefined;
}

// --- Formulas --------------------------------------------------------------

function statusOf(
	ghost?: boolean,
	circular?: boolean,
): FormulaStatus2 | undefined {
	if (circular) return "circular";
	if (ghost) return "ghost";
	return undefined;
}

function ratioFormula(spec: RatioSpec, status?: FormulaStatus2): Formula2 {
	const den = spec.denominator.unit
		? { value: spec.denominator.value, unit: spec.denominator.unit }
		: { value: spec.denominator.value };
	return {
		kind: "ratio",
		num: atomic(spec.numerator.value, spec.numerator.unit),
		den,
		target: spec.targetId,
		...(status ? { status } : {}),
	};
}

function formulaOf(usage: Usage): Formula2 | undefined {
	const formula = usage.formula;
	if (!formula) return undefined;
	const status = statusOf(formula.isGhost, usage.isCircular);
	if ("ratio" in formula) return ratioFormula(formula.ratio, status);
	return {
		kind: "percent",
		percent: formula.percent,
		target: usage.dependencies?.[0] ?? slugify(formula.target),
		...(status ? { status } : {}),
	};
}

// --- Tokens ----------------------------------------------------------------

interface Lookup {
	ingredientIds: Set<string>;
	ingredientByName: Map<string, string>;
	cookwareIds: Set<string>;
	cookwareByName: Map<string, string>;
	sectionByTitle: Map<string, number>;
	/** The ids of the task graph, to link a passive timer to its own task. */
	taskIds: Set<string>;
}

/** Section ids: opaque for a consumer, `s0` the first (format 2 RFC 3.2). */
function sectionId(index: number): string {
	return `s${index}`;
}

function compositeOf(usage: Usage, lookup: Lookup): CompositeRef2 | undefined {
	const c = usage.composite;
	if (!c) return undefined;
	const parent = lookup.ingredientIds.has(c.parent)
		? c.parent
		: slugify(c.parent);
	const written = amountOf({
		qty: c.quantity,
		unit: c.unit,
		parts: c.parts,
		invalidNumber: c.invalidNumber,
		invalidParts: c.invalidParts,
	});
	const ref: CompositeRef2 = { parent };
	if (written) ref.amount = written;
	else {
		ref.amount = { kind: "single", value: 1 };
		ref.implicit = true;
	}
	if (c.preparation) ref.preparation = c.preparation;
	return ref;
}

function ingredientToken(usage: Usage, lookup: Lookup): IngredientToken2 {
	const modifiers = new Set(usage.modifiers ?? []);
	const token: IngredientToken2 = {
		kind: "ingredient",
		usageId: usageIdOf(usage) ?? "",
		ref: usage.id,
	};
	const amount = amountOf(usage);
	if (amount) token.amount = amount;
	const formula = formulaOf(usage);
	if (formula) token.formula = formula;
	if (usage.alias) token.alias = usage.alias;
	if (usage.preparation) token.preparation = usage.preparation;
	const composite = compositeOf(usage, lookup);
	if (composite) token.composite = composite;
	if (modifiers.has("optional")) token.optional = true;
	if (modifiers.has("hidden")) token.hidden = true;
	// A text amount is never scaled, and says so itself: `fixed` is the `=`.
	if (usage.fixed && typeof usage.qty !== "string") token.fixed = true;
	if (modifiers.has("bakers_percentage")) token.bakersBase = true;
	if (usage.type === "reference" || modifiers.has("reference"))
		token.reference = true;
	return token;
}

function cookwareToken(usage: Usage): CookwareToken2 {
	const modifiers = new Set(usage.modifiers ?? []);
	const token: CookwareToken2 = {
		kind: "cookware",
		usageId: usageIdOf(usage) ?? "",
		ref: usage.id,
	};
	const amount = amountOf(usage);
	if (amount) token.amount = amount;
	if (usage.alias) token.alias = usage.alias;
	if (usage.preparation) token.preparation = usage.preparation;
	if (modifiers.has("optional")) token.optional = true;
	if (modifiers.has("hidden")) token.hidden = true;
	// The documented rule (`cookware.mdx`, "Scaling behavior", RFC 7.6.7): an
	// amount scales unless written `#=`, the only mention the parser leaves
	// without `fixed: false`.
	if (usage.fixed !== false) token.fixed = true;
	if (modifiers.has("reference")) token.reference = true;
	return token;
}

/**
 * A timer's amount as written (RFC 4.4): a duration of several terms
 * (`1h30`, `1:30 h`, `1h + 30min`) is a sum, like an ingredient's, its
 * total the quantity kitchen computed. A single term keeps kitchen's
 * quantity. A range of sums (`1h30-2h`) has no form of its own: kitchen's
 * range, in the finest unit written.
 */
function timerAmount(timer: ProcessedTimer): Amount2 | undefined {
	const amount = amountOf({ quantity: timer.quantity, unit: timer.unit });
	if (!amount || !timer.raw || timer.ratio) return amount;
	const parsed = parseDuration(timer.raw);
	if (!parsed.ok || parsed.sides.length !== 1) return amount;
	const parts = parsed.sides[0].parts;
	if (parts.length < 2 || amount.kind === "compound" || amount.kind === "text")
		return amount;
	return {
		kind: "compound",
		parts: parts.map((p) => ({
			amount: { kind: "single", value: p.value, unit: DISPLAY_UNIT[p.unit] },
		})),
		total: amount,
	};
}

/** Whole seconds of a timer Gram reads, a range kept as one. */
function timerSeconds(timer: ProcessedTimer): Value2 | undefined {
	const { quantity, unit } = timer;
	if (typeof quantity !== "number" && !isQuantityValue(quantity))
		return undefined;
	const { min, max } = quantityToMinutesRange({ value: quantity, unit });
	if (!Number.isFinite(min) || !Number.isFinite(max)) return undefined;
	return min === max
		? { kind: "single", value: seconds(min) }
		: { kind: "range", min: seconds(min), max: seconds(max) };
}

function timerToken(timer: ProcessedTimer): TimerToken2 {
	const token: TimerToken2 = { kind: "timer" };
	if (timer.isPassive) token.passive = true;
	if (timer.name) token.name = timer.name;
	const amount = timerAmount(timer);
	if (amount) token.amount = amount;
	// A duration Gram cannot read is kept as written, never guessed.
	else if (!timer.ratio && timer.raw)
		token.amount = { kind: "text", text: timer.raw };
	if (timer.ratio)
		token.formula = ratioFormula(timer.ratio, statusOf(timer.ratio.isGhost));
	const secs = amount ? timerSeconds(timer) : undefined;
	if (secs) token.seconds = secs;
	return token;
}

function temperatureToken(t: ProcessedTemperature): TemperatureToken2 {
	const token: TemperatureToken2 = { kind: "temperature" };
	if (t.name) token.name = t.name;
	if (t.quantity) token.amount = atomic(t.quantity, t.unit);
	else if (t.invalidNumber !== undefined)
		token.amount = {
			kind: "text",
			text: writtenRefused(t.invalidNumber, t.text),
		};
	else if (t.text) token.amount = { kind: "text", text: t.text };
	if (t.celsiusRange)
		token.celsius = {
			kind: "range",
			min: t.celsiusRange.min,
			max: t.celsiusRange.max,
		};
	else if (t.celsius !== undefined)
		token.celsius = { kind: "single", value: t.celsius };
	if (t.note) token.note = t.note;
	return token;
}

function tokenOf(
	token: Exclude<StepToken, string>,
	section: ProcessedSection,
	lookup: Lookup,
): StepToken2 {
	const kind = tokenKind(token, section);
	switch (kind) {
		case "ingredient":
		case "reference":
			return ingredientToken(token as Usage, lookup);
		case "cookware":
			return cookwareToken(token as Usage);
		case "alternative": {
			const options = (token as Usage).options ?? [];
			const first = options[0];
			if (first !== undefined && tokenKind(first, section) === "cookware")
				return {
					kind: "alternative",
					of: "cookware",
					options: options.map((o) => cookwareToken(o as Usage)),
				};
			return {
				kind: "alternative",
				of: "ingredient",
				options: options.map((o) => ingredientToken(o as Usage, lookup)),
			};
		}
		case "declaration":
			return { kind: "declaration", ref: (token as { id: string }).id };
		case "timer":
			return timerToken(token as ProcessedTimer);
		case "temperature":
			return temperatureToken(token as ProcessedTemperature);
		case "checkpoint": {
			const c = token as { state: string; note?: string };
			return c.note
				? { kind: "checkpoint", text: c.state, note: c.note }
				: { kind: "checkpoint", text: c.state };
		}
		case "comment":
			return { kind: "comment", text: (token as { value: string }).value };
		case "text":
			throw new Error("unreachable: text is handled by the caller");
	}
}

// --- Sections --------------------------------------------------------------

function retroPlanningOf(rp: RetroPlanning): RetroPlanning2 {
	if (rp.value === undefined || rp.sign === undefined || rp.unit === undefined)
		return { kind: "text", text: rp.raw };
	return { kind: "offset", offset: rp.sign * rp.value, unit: rp.unit };
}

function stepItemOf(
	item: ProcessedStepItem,
	section: ProcessedSection,
	lookup: Lookup,
	at: { section: number; step: number },
): StepItem2 {
	if (item.type === "comment") return { kind: "comment", text: item.value };
	// A passive timer with a duration has its own task, numbered in the step
	// as the task graph numbers it (`stepTiming`).
	let passive = 0;
	const content: StepContent2[] = [];
	item.content.forEach((token, i) => {
		// The parser keeps no blank after an element: the text reads the space
		// the views would draw (`spaceAfterElement`), as a string of its own
		// between two elements.
		const prev = item.content[i - 1];
		const spaced =
			typeof prev === "object" &&
			prev.type !== "comment" &&
			spaceAfterElement(token);
		if (typeof token === "string") {
			content.push(spaced ? ` ${token}` : token);
			return;
		}
		if (spaced) content.push(" ");
		const out = tokenOf(token, section, lookup);
		const timer = token as ProcessedTimer;
		if (out.kind === "timer" && timer.isPassive && timer.quantity) {
			const task = taskIds.timer(at.section, at.step, passive++);
			if (lookup.taskIds.has(task)) out.task = task;
		}
		content.push(out);
	});
	const id = taskIds.step(at.section, at.step);
	return item.action
		? { kind: "step", id, action: item.action, content }
		: { kind: "step", id, content };
}

function sectionOf(
	section: ProcessedSection,
	index: number,
	lookup: Lookup,
	graph: CompilationResult["tasks"]["sections"][number] | undefined,
): Section2 {
	const out: Section2 = { id: sectionId(index), steps: [] };
	if (section.title) out.title = section.title;
	// The scheduler's reading of the anchor: days count back from service
	// (-1 the day before), the deadline in seconds before the end.
	const day = graph?.day ?? 0;
	if (day !== 0) out.day = -day;
	if (graph?.deadline !== undefined) out.deadline = -seconds(graph.deadline);
	if (section.retro_planning)
		out.retroPlanning = retroPlanningOf(section.retro_planning);
	// Format 1 writes the section's declared *name* here (`tofu$marinated`
	// once modules renamed it), a step's id elsewhere: format 2 has one id
	// space, the registry's, whose ids are slugs of the names.
	const produces = section.intermediate_preparation;
	if (produces)
		out.produces = lookup.ingredientIds.has(produces)
			? produces
			: slugify(produces);
	out.steps = section.steps.map((s, step) =>
		stepItemOf(s, section, lookup, { section: index, step }),
	);
	return out;
}

// --- Meta ------------------------------------------------------------------

const TEXT_KEYS = [
	"title",
	"description",
	"category",
	"date",
	"lastUpdated",
	"language",
	"makes",
	"notes",
] as const;
const LIST_KEYS = ["author", "source", "tags"] as const;

function densitiesOf(
	value: string | string[],
): Record<string, number> | undefined {
	const read = readFrontmatterDensities(value);
	if (!read) return undefined;
	const out: Record<string, number> = {};
	for (const [name, n] of read) out[slugify(name)] = n;
	return out;
}

/**
 * The typed keys are the canonical frontmatter keys (`FRONTMATTER_KEYS`, a
 * test checks it); everything else goes to `custom` as written: unknown keys,
 * deprecated ones (`servings`, `yield`, `yields`, already warned about by
 * `DEPRECATED_FRONTMATTER_KEY`), and a known key whose value Gram cannot read
 * (`INVALID_FRONTMATTER_VALUE`, same readers: `isReadableFrontmatterValue`).
 * Also reads an imported module's frontmatter (`ModuleEntry2.meta`,
 * `@gram-lang/modules/format2`).
 */
export function metaOf(meta: CompilationResult["meta"]): Meta2 {
	const out: Meta2 = {};
	const custom: Record<string, string | string[]> = {};
	const handled = new Set<string>();
	for (const key of TEXT_KEYS) {
		const v = meta[key];
		if (v === undefined) continue;
		handled.add(key);
		if (typeof v === "string") out[key] = v;
		else custom[key] = v;
	}
	for (const key of LIST_KEYS) {
		const v = meta[key];
		if (v === undefined) continue;
		handled.add(key);
		out[key] = Array.isArray(v) ? v : [v];
	}
	if (meta.portions !== undefined) {
		handled.add("portions");
		const count = readFrontmatterCount(meta.portions);
		if (count) out.portions = count;
		else custom.portions = meta.portions;
	}
	if (meta.densities !== undefined) {
		handled.add("densities");
		const d = densitiesOf(meta.densities);
		if (d) out.densities = d;
		else custom.densities = meta.densities;
	}
	for (const [key, v] of Object.entries(meta))
		if (!handled.has(key)) custom[key] = v;
	if (Object.keys(custom).length > 0) out.custom = custom;
	return out;
}

// --- Registry --------------------------------------------------------------

function registryOf(registry: CompilationResult["registry"]): Registry2 {
	const ingredients: Record<string, IngredientDef2> = {};
	for (const [id, e] of Object.entries(registry.ingredients)) {
		const def: IngredientDef2 = { name: e.name };
		if (e.is_intermediate) def.intermediate = true;
		if (e.is_composite && !e.parent) def.composite = true;
		if (e.is_module_synthetic) def.synthetic = true;
		ingredients[id] = def;
	}
	const out: Registry2 = { ingredients };
	const cookware = Object.entries(registry.cookware);
	if (cookware.length > 0)
		out.cookware = Object.fromEntries(
			cookware.map(([id, e]) => [id, { name: e.name }]),
		);
	return out;
}

// --- Shopping list and cookware ------------------------------------------

/**
 * The shopping list computed again from the compiled sections, with what
 * format 1 never wrote (`ShoppingTrace`): the same pure computation as
 * `compile` (and `applyScale`), on a copy, since it marks the mentions of a
 * cycle. Internal: the tests check it gives back `shopping_list`.
 */
export function shoppingWithTrace(result: CompilationResult): {
	list: ReturnType<typeof generateShoppingList>;
	trace: ShoppingTrace;
} {
	const registry: Registry = {
		ingredients: new Map(Object.entries(result.registry.ingredients)),
		cookware: new Map(Object.entries(result.registry.cookware)),
		warnings: [],
	};
	const trace: ShoppingTrace = {
		unaggregated: new Map(),
		composites: new Map(),
	};
	const list = generateShoppingList(
		structuredClone(result.sections),
		registry,
		undefined,
		trace,
	);
	return { list, trace };
}

function totalAmount(
	total: TermsTotal | null | undefined,
): AtomicAmount2 | undefined {
	if (!total) return undefined;
	return atomic(total.qty, total.unit);
}

function flags<T extends object>(
	target: T,
	modifiers: readonly string[] | undefined,
	keys: readonly ("optional" | "hidden")[],
): T {
	for (const key of keys)
		if (modifiers?.includes(key))
			(target as Record<string, unknown>)[key] = true;
	return target;
}

function shoppingItem(
	item: ShoppingListItem,
	trace: ShoppingTrace,
): ShoppingItem2 {
	const out: ShoppingItem2 = {
		kind: "item",
		ref: item.id,
		usageIds: item.usageIds ?? [],
	};
	const total: AtomicAmount2 | undefined = item.range
		? {
				kind: "range",
				min: item.range.min,
				max: item.range.max,
				...(item.unit ? { unit: item.unit } : {}),
			}
		: item.qty !== undefined
			? atomic(item.qty, item.unit)
			: undefined;
	if (item.parts && item.parts.length > 0) {
		const compound = amountOf({ parts: item.parts });
		if (compound?.kind === "compound") {
			if (total) compound.total = total;
			out.amount = compound;
		}
	} else if (total) out.amount = total;
	const unaggregated = trace.unaggregated.get(item);
	if (unaggregated) out.unaggregated = unaggregated;
	flags(out, item.modifiers, ["optional", "hidden"]);
	if (item.fixed) out.fixed = true;
	return out;
}

function shoppingComposite(
	item: CompositeItem,
	trace: ShoppingTrace,
): ShoppingComposite2 {
	const lines = trace.composites.get(item) ?? [];
	const out: ShoppingComposite2 = {
		kind: "composite",
		ref: item.id,
		amount: atomic(item.qty, item.unit),
		children: [],
	};
	item.usage.forEach((usage, i) => {
		const line = lines[i];
		const amount = amountOf(usage);
		if (line?.direct) {
			if (amount) out.direct = { amount, usageIds: line.usageIds };
			return;
		}
		const child: CompositeChild2 = {
			ref: usage.id as string,
			usageIds: line?.usageIds ?? [],
			parentAmount: totalAmount(line?.draw) ?? { kind: "single", value: 1 },
		};
		if (amount) child.amount = amount;
		if (line?.implicit) child.implicit = true;
		// Key order of the RFC: amount before parentAmount.
		const { ref, usageIds, amount: a, parentAmount, implicit } = child;
		out.children.push({
			ref,
			usageIds,
			...(a ? { amount: a } : {}),
			parentAmount,
			...(implicit ? { implicit } : {}),
		});
	});
	// Key order of the RFC: direct before children.
	const { kind, ref, amount, direct, children } = out;
	return { kind, ref, amount, ...(direct ? { direct } : {}), children };
}

/**
 * Projects a shopping list with the trace of its entries, looked up by object
 * identity. Internal: the analyzer projects its own list (merged, its
 * formulas resolved) with a trace it maps onto it.
 */
export function shoppingEntriesOf(
	list: readonly CompilationResult["shopping_list"][number][],
	trace: ShoppingTrace,
): ShoppingEntry2[] {
	return list.map((entry): ShoppingEntry2 => {
		if (entry.type === "composite")
			return shoppingComposite(entry as CompositeItem, trace);
		if (entry.type === "alternative")
			return {
				kind: "alternative",
				options: ((entry as Usage).options ?? []).map((o) => {
					const option = o as Usage;
					const out: ShoppingItem2 = {
						kind: "item",
						ref: option.id,
						usageIds: [usageIdOf(option) ?? ""],
					};
					const amount = amountOf(option);
					if (amount) out.amount = amount;
					flags(out, option.modifiers, ["optional", "hidden"]);
					if (option.fixed && typeof option.qty !== "string") out.fixed = true;
					return out;
				}),
			};
		return shoppingItem(entry as ShoppingListItem, trace);
	});
}

/** Every usage id an entry gathers, in any order. */
function entryUsageIds(entry: ShoppingEntry2): string[] {
	switch (entry.kind) {
		case "item":
			return entry.usageIds;
		case "alternative":
			return entry.options.flatMap((o) => o.usageIds);
		case "composite":
			return [
				...(entry.direct?.usageIds ?? []),
				...entry.children.flatMap((c) => c.usageIds),
			];
	}
}

/** Usage ids count the mentions in recipe order (`usageIdOf`). */
function firstMention(ids: readonly string[]): number {
	return ids.reduce((min, id) => Math.min(min, Number(id)), Infinity);
}

/**
 * The contract order of a shopping list (RFC 4.6): first mention, composites
 * and alternatives in their place too. Stable: entries of one first mention
 * (a composite's two unit families) keep their order.
 */
export function inMentionOrder(entries: ShoppingEntry2[]): ShoppingEntry2[] {
	return entries
		.map((entry, i) => ({ entry, i, at: firstMention(entryUsageIds(entry)) }))
		.sort((a, b) => a.at - b.at || a.i - b.i)
		.map(({ entry }) => entry);
}

/**
 * A line from a single mention keeps that mention's amount, a fraction
 * included (RFC 4.6: `1/2`, not `0.5`); a line that adds several up is
 * decimal. Only a fraction differs: any other single amount is the same.
 */
export function keepMentionFractions(
	entries: ShoppingEntry2[],
	sections: Section2[],
): void {
	const fractions = new Map<string, Amount2>();
	// What a composite child's mention draws on its parent (`<@lemon{1/2}`).
	const parentFractions = new Map<string, Amount2>();
	const visit = (v: unknown): void => {
		if (Array.isArray(v)) v.forEach(visit);
		else if (typeof v === "object" && v !== null) {
			const o = v as Record<string, unknown>;
			const amount = o.amount as Amount2 | undefined;
			if (o.kind === "ingredient" && amount?.kind === "fraction")
				fractions.set(o.usageId as string, amount);
			const draw = (o.composite as CompositeRef2 | undefined)?.amount;
			if (o.kind === "ingredient" && draw?.kind === "fraction")
				parentFractions.set(o.usageId as string, draw);
			Object.values(o).forEach(visit);
		}
	};
	visit(sections);
	/** The mention's fraction, if `ids` is that one mention and `amount` its value. */
	const single = (
		ids: readonly string[],
		amount: Amount2 | undefined,
		from: Map<string, Amount2>,
	): Amount2 | undefined => {
		const fraction = ids.length === 1 ? from.get(ids[0] as string) : undefined;
		return fraction?.kind === "fraction" &&
			amount?.kind === "single" &&
			amount.value === fraction.value &&
			amount.unit === fraction.unit
			? { ...fraction }
			: undefined;
	};
	const fix = (line: { usageIds: string[]; amount?: Amount2 }) => {
		const fraction = single(line.usageIds, line.amount, fractions);
		if (fraction) line.amount = fraction;
	};
	for (const entry of entries) {
		if (entry.kind === "item") fix(entry);
		else if (entry.kind === "alternative") entry.options.forEach(fix);
		else if (entry.kind === "composite") {
			entry.children.forEach(fix);
			// One child of one mention and no direct use: the parent's line is
			// that mention's draw.
			const [child, ...others] = entry.children;
			if (!child || others.length > 0 || entry.direct) continue;
			const draw =
				single(child.usageIds, child.parentAmount, parentFractions) ??
				child.parentAmount;
			if (draw?.kind !== "fraction" || child.usageIds.length !== 1) continue;
			child.parentAmount = draw;
			if (
				entry.amount?.kind === "single" &&
				draw.kind === "fraction" &&
				entry.amount.value === draw.value &&
				entry.amount.unit === draw.unit
			)
				entry.amount = { ...draw };
		}
	}
}

function cookwareItem(entry: Usage, mentions: readonly Usage[]): CookwareItem2 {
	const out: CookwareItem2 = {
		kind: "item",
		ref: entry.id,
		usageIds: mentions.map((m) => usageIdOf(m) ?? ""),
	};
	const amount = amountOf(entry);
	if (amount) out.amount = amount;
	flags(out, entry.modifiers, ["optional"]);
	if (entry.fixed !== false) out.fixed = true;
	return out;
}

function cookwareListOf(result: CompilationResult): CookwareEntry2[] {
	return recipeCookwareGroups(result.sections).map(({ entry, mentions }) => {
		if (entry.type !== "alternative") return cookwareItem(entry, mentions);
		return {
			kind: "alternative",
			options: (entry.options ?? []).map((o, i) =>
				cookwareItem(
					o as Usage,
					mentions.map((m) => (m.options?.[i] ?? m) as Usage),
				),
			),
		};
	});
}

// --- Tasks and schedule (whole seconds) -----------------------------------

/**
 * Minutes to whole seconds. Open point (RFC v0.3, 3.3): the RFC rounds in the
 * internal computation, before ALAP; the skeleton rounds here, which keeps
 * `end = start + duration` only while the minutes are whole seconds (every
 * conformance case so far).
 */
function seconds(minutes: number): number {
	return Math.round(minutes * 60);
}

function durationOf(d: TaskDuration, implicit?: boolean): TaskDuration2 {
	const out: TaskDuration2 = { nominal: seconds(d.nominal) };
	if (d.min !== undefined) out.min = seconds(d.min);
	if (d.max !== undefined) out.max = seconds(d.max);
	if (implicit) out.implicit = true;
	return out;
}

function prepItemOf(item: MiseEnPlaceItem): PrepItem2 {
	if (item.kind === "gather")
		return {
			kind: "gather",
			of: item.target,
			// Set by `tasksWithRefs`, outside the format 1 type on purpose.
			refs: (item as { refs?: string[] }).refs ?? [],
			duration: seconds(item.duration),
		};
	const out: PrepItem2 = {
		kind: "prepare",
		of: item.ref.type,
		ref: item.ref.id,
		duration: seconds(item.duration),
	};
	if (item.intermediate) out.intermediate = true;
	return out;
}

/** The steps whose duration is the default 2 minutes (#406), by task id. */
function implicitSteps(result: CompilationResult): Set<string> {
	const ids = new Set<string>();
	result.sections.forEach((section, s) => {
		section.steps.forEach((step, i) => {
			if (step.type !== "step") return;
			const { fact, schedule } = stepTiming(step.content, s, i);
			if (fact.implicit) ids.add(schedule.taskId);
		});
	});
	return ids;
}

function taskOf(task: Task, implicit: Set<string>): Task2 {
	const after = task.after.length > 0 ? { after: [...task.after] } : {};
	switch (task.kind) {
		case "prep":
			return {
				kind: "prep",
				id: task.id,
				section: sectionId(task.section),
				...(task.intermediate ? { intermediate: task.intermediate } : {}),
				duration: durationOf(task.duration),
				items: task.items.map(prepItemOf),
				...after,
			};
		case "step":
			return {
				kind: "step",
				id: task.id,
				section: sectionId(task.section),
				duration: durationOf(task.duration, implicit.has(task.id)),
				...(task.produces ? { produces: [...task.produces] } : {}),
				...(task.consumes ? { consumes: [...task.consumes] } : {}),
				...after,
			};
		case "passive":
			return {
				kind: "passive",
				id: task.id,
				section: sectionId(task.section),
				step: taskIds.step(task.section, task.step),
				...(task.track ? { track: task.track } : {}),
				...(task.offset ? { offset: seconds(task.offset) } : {}),
				duration: durationOf(task.duration),
				...after,
			};
	}
}

/**
 * One origin of time, the service (RFC 3.3): format 1 counts from the first
 * task, and the last block ends at `totalTime`. Rounded first, then
 * shifted, so a block still lasts what its task says.
 */
/**
 * The ids each gather item counts (RFC 7.6.3: `refs`, not a count). Format 1
 * writes counts only: the projection reads the owner of every id again
 * (`analyzeMiseEnPlace`, the computation `compile` ran) and splits it as
 * the task graph does (`prepTasksOf`): an intermediate's own preparation
 * gathers it alone, the section's raw part the rest.
 */
function tasksWithRefs(result: CompilationResult): Task[] {
	const registry: Registry = {
		ingredients: new Map(Object.entries(result.registry.ingredients)),
		cookware: new Map(Object.entries(result.registry.cookware)),
		warnings: [],
	};
	const { owned, gathered } = analyzeMiseEnPlace(result.sections, registry);
	return result.tasks.tasks.map((task) => {
		if (task.kind !== "prep") return task;
		const items = task.items.map((item) => {
			if (item.kind !== "gather") return item;
			const later = new Set(gathered.get(task.section) ?? []);
			const refs = task.intermediate
				? [task.intermediate]
				: (owned[item.target].get(task.section) ?? []).filter(
						(id) => item.target === "cookware" || !later.has(id),
					);
			return { ...item, refs };
		});
		return { ...task, items };
	});
}

/**
 * The schedule with its gather items' `refs`: laid out again from the task
 * graph with `refs`, on the options it was laid out with (`layout` is pure,
 * and merges the `refs` of the items it merges). A test checks it gives back
 * the schedule of format 1, `refs` aside.
 */
function scheduleWithRefs(
	result: CompilationResult,
	tasks: Task[],
): Schedule | undefined {
	const { schedule } = result;
	if (!schedule) return undefined;
	return layout(
		{ tasks, sections: result.tasks.sections },
		{ miseEnPlace: schedule.miseEnPlace, rests: schedule.rests },
	).schedule;
}

function blockOf(block: ScheduleBlock, service: number): ScheduleBlock2 {
	const out: ScheduleBlock2 = {
		task: block.task,
		start: seconds(block.start) - service,
		end: seconds(block.end) - service,
	};
	if (block.kind === "prep") {
		if (block.deferred) out.deferred = true;
		if (block.items) out.items = block.items.map(prepItemOf);
	}
	return out;
}

function scheduleOf(schedule: Schedule): Schedule2 {
	const service = seconds(schedule.totalTime);
	return {
		options: { miseEnPlace: schedule.miseEnPlace, rests: schedule.rests },
		totalTime: seconds(schedule.totalTime),
		activeTime: seconds(schedule.activeTime),
		preparationTime: seconds(schedule.preparationTime),
		idleTime: seconds(schedule.idleTime),
		blocks: schedule.blocks.map((b) => blockOf(b, service)),
		days: schedule.days.map((d) => ({
			day: d.day === 0 ? 0 : -d.day,
			start: seconds(d.start) - service,
			end: seconds(d.end) - service,
			sections: d.sections.map(sectionId),
		})),
	};
}

// --- Warnings --------------------------------------------------------------

/**
 * What a warning is about, as a registry id. `UNDEFINED_REFERENCE` keeps the
 * id its token points at though it resolves to nothing (RFC 7.6.10, the only
 * dangling `ref` admitted); otherwise a name the registry does not hold gives
 * no `ref`.
 */
/** Codes raised on an ingredient or a cookware alike, by name only. */
const ON_INGREDIENT_OR_COOKWARE = new Set<string>([
	"INVALID_MODIFIER_COMBINATION",
	"INVALID_QUANTITY",
	"AMBIGUOUS_NUMBER",
]);

function warningRef(
	w: Warning,
	lookup: Lookup,
): Pick<Warning2, "ref" | "refKind"> {
	if (w.code === "PASSIVE_OVERLAP_SAME_COOKWARE") {
		const id = w.data?.cookware;
		return typeof id === "string" && lookup.cookwareIds.has(id)
			? { ref: id, refKind: "cookware" }
			: {};
	}
	if (w.item === undefined) return {};
	if (w.code === "ALIAS_AFTER_BLANK" && w.data?.kind === "cookware") {
		const id = lookup.cookwareByName.get(w.item);
		return id !== undefined ? { ref: id, refKind: "cookware" } : {};
	}
	const id = lookup.ingredientIds.has(w.item)
		? w.item
		: lookup.ingredientByName.get(w.item);
	if (ON_INGREDIENT_OR_COOKWARE.has(w.code)) {
		// Format 1 names the element, not its registry (these codes predate
		// 1.3.0, so no field is added there): a name in one registry only
		// says which; a name in both gives no `ref`.
		const tool = lookup.cookwareByName.get(w.item);
		if (tool === undefined)
			return id !== undefined ? { ref: id, refKind: "ingredient" } : {};
		return id === undefined ? { ref: tool, refKind: "cookware" } : {};
	}
	if (id !== undefined) return { ref: id, refKind: "ingredient" };
	if (w.code === "UNDEFINED_REFERENCE")
		return { ref: slugify(w.item), refKind: "ingredient" };
	return {};
}

// Copied into `ref`/`refKind`, never repeated in `data`.
const DATA_IN_REF: Record<string, readonly string[]> = {
	PASSIVE_OVERLAP_SAME_COOKWARE: ["cookware"],
	ALIAS_AFTER_BLANK: ["kind"],
};

function warningOf(w: Warning, lookup: Lookup): Warning2 {
	const out: Warning2 = { code: w.code, message: w.message };
	// Open point (RFC v0.3, 4.8): a warning carries its section's title only;
	// two sections with one title (frequent with `@use`) take the first.
	const section =
		w.section != null ? lookup.sectionByTitle.get(w.section) : undefined;
	if (section !== undefined) out.section = sectionId(section);
	Object.assign(out, warningRef(w, lookup));
	if (w.data) {
		const data: Record<string, string | number | boolean> = {};
		const inRef = DATA_IN_REF[w.code] ?? [];
		for (const [k, v] of Object.entries(w.data))
			if (
				!inRef.includes(k) &&
				(typeof v === "string" ||
					typeof v === "number" ||
					typeof v === "boolean")
			)
				data[k] = v;
		if (Object.keys(data).length > 0) out.data = data;
	}
	const uri = w.loc?.uri ?? w.uri;
	if (w.loc)
		out.loc = uri
			? { start: w.loc.start, end: w.loc.end, uri }
			: { start: w.loc.start, end: w.loc.end };
	return out;
}

// --- Root ------------------------------------------------------------------

/**
 * Projects a compiled recipe into format 2. Experimental until 2.0: the
 * shape follows the format 2 RFC and may still change in a 1.x minor.
 */
export function toCompiled2(result: CompilationResult): Compiled2 {
	const lookup: Lookup = {
		ingredientIds: new Set(Object.keys(result.registry.ingredients)),
		ingredientByName: new Map(
			Object.values(result.registry.ingredients).map((e) => [e.name, e.id]),
		),
		cookwareIds: new Set(Object.keys(result.registry.cookware)),
		cookwareByName: new Map(
			Object.values(result.registry.cookware).map((e) => [e.name, e.id]),
		),
		sectionByTitle: new Map(),
		taskIds: new Set((result.tasks?.tasks ?? []).map((t) => t.id)),
	};
	result.sections.forEach((s, i) => {
		if (s.title && !lookup.sectionByTitle.has(s.title))
			lookup.sectionByTitle.set(s.title, i);
	});

	const out: Compiled2 = {
		format: 2,
		stage: "compiled",
		generator: result.generator,
		...(result.slug ? { slug: result.slug } : {}),
		...(result.scaleFactor != null && result.scaleFactor !== 1
			? { scaleFactor: result.scaleFactor }
			: {}),
		meta: metaOf(result.meta),
		registry: registryOf(result.registry),
		sections: result.sections.map((s, i) =>
			sectionOf(s, i, lookup, result.tasks?.sections[i]),
		),
	};
	const { list, trace } = shoppingWithTrace(result);
	const shoppingList = inMentionOrder(shoppingEntriesOf(list, trace));
	keepMentionFractions(shoppingList, out.sections);
	if (shoppingList.length > 0) out.shoppingList = shoppingList;
	const cookware = cookwareListOf(result);
	if (cookware.length > 0) out.cookware = cookware;
	const tasks = result.tasks?.tasks.length ? tasksWithRefs(result) : [];
	if (tasks.length > 0) {
		const implicit = implicitSteps(result);
		out.tasks = tasks.map((t) => taskOf(t, implicit));
	}
	const schedule = scheduleWithRefs(result, tasks);
	if (schedule) out.schedule = scheduleOf(schedule);
	if (result.warnings.length > 0)
		out.warnings = result.warnings.map((w) => warningOf(w, lookup));
	return out;
}
