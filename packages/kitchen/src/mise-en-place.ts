import { sumDuration } from "@gram-lang/scheduler";
import type {
	MiseEnPlaceItem,
	ProcessedSection,
	Registry,
	SectionMiseEnPlace,
	StepToken,
	Usage,
} from "./types";
import { isUsage, type TokenKindContext, tokenKind } from "./token-kind";
import { usageIdOf } from "./usage-id";
import { slugify } from "./utils";

// Internal: not re-exported by index.ts. The public entry points are
// `computeMiseEnPlace` and `calculatePreparationTime` (metrics.ts).

// Tracks the ingredient's stable `id` rather than a display name — the label is
// resolved to a name via the registry at render time, the same way every other
// ingredient reference in the compiled output is (shopping list, section lists).
const countPrep = (
	item: StepToken | undefined,
): { duration: number; id?: string; usage?: Usage } => {
	let localTime = 0;
	if (!item || typeof item === "string") return { duration: 0 };

	if (!isUsage(item)) return { duration: 0 };
	let itemId: string | undefined = item.id;
	let usage: Usage | undefined = item;

	const options = "options" in item ? item.options : undefined;
	if (options && Array.isArray(options)) {
		// For alternative choices, take the longest preparation path
		let maxOpt = 0;
		options.forEach((opt) => {
			const res = countPrep(opt);
			if (res.duration > maxOpt) {
				maxOpt = res.duration;
				if (res.id) itemId = res.id;
				usage = res.usage;
			}
		});
		localTime += maxOpt;
	} else if (item.type === undefined && item.id && item.preparation) {
		// createCleanUsage never sets `.type` on a plain ingredient, so an
		// `item.type === "ingredient"` check would always be dead — this is
		// the only branch that ever actually adds the 2min preparation
		// overhead for a non-alternative ingredient.
		localTime += 2;
	}

	return { duration: localTime, id: itemId, usage };
};

// Ids a usage touches: itself, every option of an alternative, and the parent
// of a composite (resolved through the same slugify the registry uses).
// With `skipCookwareOf`, cookware mentions are left out. The group of an
// alternative (`a|b`) carries a generic id of its own, which is no registry
// entry: only its options count.
const collectUsageIds = (
	usage: Usage | StepToken,
	out: Set<string>,
	skipCookwareOf?: TokenKindContext,
): void => {
	if (!isUsage(usage)) return;
	// An ingredient and a piece of cookware read the same in a step's text
	// (`#moule` and `@moule` are both `{ id: "moule" }`): tokenKind tells
	// them apart through the section.
	if (skipCookwareOf && tokenKind(usage, skipCookwareOf) === "cookware") {
		return;
	}
	if (usage.type === "alternative") {
		for (const opt of usage.options) collectUsageIds(opt, out, skipCookwareOf);
		return;
	}
	if (usage.id) out.add(usage.id);
	if (usage.composite?.parent) out.add(slugify(usage.composite.parent));
};

/**
 * What the scheduler needs to know about intermediates to place their
 * preparation: which section makes each one, and which ones each section
 * gathers (a gather item only carries their count).
 */
export interface MiseEnPlaceAnalysis {
	entries: SectionMiseEnPlace[];
	/** Intermediate id -> index of the section that makes it. */
	producers: Map<string, number>;
	/** Section index -> ids of the intermediates its gather item counts. */
	gathered: Map<number, string[]>;
	/**
	 * Section index -> every id its gather items count, in registry order: the
	 * format 2 projection lists them (`gather.refs`).
	 */
	owned: {
		ingredient: Map<number, string[]>;
		cookware: Map<number, string[]>;
	};
}

/**
 * The mise en place split by section (what `computeMiseEnPlace` returns), plus
 * the intermediate bookkeeping the scheduler needs.
 */
export function analyzeMiseEnPlace(
	sections: ProcessedSection[],
	registry: Registry,
): MiseEnPlaceAnalysis {
	const hasSteps = (sec: ProcessedSection) =>
		sec.steps.some((s) => s.type === "step");
	const fallbackIdx = sections.findIndex(hasSteps);
	// -1 when no section has a step: nothing can carry the cost.
	const resolveOwner = (idx: number | undefined): number =>
		idx !== undefined && sections[idx] && hasSteps(sections[idx])
			? idx
			: fallbackIdx;

	const ingredientOwner = new Map<string, number>();
	const cookwareOwner = new Map<string, number>();

	// The section that makes each intermediate: declared on the section itself
	// (`## Dough ->&dough`) or at the end of one of its steps (`... ->&dough`).
	const producerOf = new Map<string, number>();
	const markProducer = (id: string, idx: number) => {
		if (!producerOf.has(id)) producerOf.set(id, idx);
	};
	sections.forEach((sec, idx) => {
		if (sec.intermediate_preparation) {
			markProducer(slugify(sec.intermediate_preparation), idx);
		}
		for (const step of sec.steps) {
			if (step.type !== "step") continue;
			for (const token of step.content) {
				if (typeof token !== "string" && token.type === "declaration")
					markProducer(token.id, idx);
			}
		}
	});

	sections.forEach((sec, idx) => {
		const touched = new Set<string>();
		for (const u of sec.ingredients) collectUsageIds(u, touched);
		for (const step of sec.steps) {
			if (step.type === "step") {
				for (const c of step.content) {
					collectUsageIds(c, touched, sec);
				}
			}
		}
		for (const id of touched) {
			// An intermediate is fetched where it is used, not where it is made:
			// the section producing it doesn't count as a use.
			if (producerOf.get(id) === idx) continue;
			if (registry.ingredients.has(id) && !ingredientOwner.has(id)) {
				ingredientOwner.set(id, idx);
			}
		}

		const touchedCookware = new Set<string>();
		for (const u of sec.cookware) collectUsageIds(u, touchedCookware);
		for (const id of touchedCookware) {
			if (registry.cookware.has(id) && !cookwareOwner.has(id)) {
				cookwareOwner.set(id, idx);
			}
		}
	});

	// Every ingredient is gone and fetched (weighed, set on the counter) once,
	// in the first section that uses it. That holds for an intermediate too —
	// 100 g of `&dough` still has to be weighed out — but at the section that
	// uses it, not the one that makes it. An intermediate nobody reuses stays
	// with its own section, so the total never depends on how it is used.
	const ingredientCount = new Map<number, number>();
	const intermediateCount = new Map<number, number>();
	const gathered = new Map<number, string[]>();
	const owned = {
		ingredient: new Map<number, string[]>(),
		cookware: new Map<number, string[]>(),
	};
	const own = (map: Map<number, string[]>, owner: number, id: string) => {
		const ids = map.get(owner);
		if (ids) ids.push(id);
		else map.set(owner, [id]);
	};
	for (const id of registry.ingredients.keys()) {
		const owner = resolveOwner(ingredientOwner.get(id) ?? producerOf.get(id));
		if (owner === -1) continue;
		ingredientCount.set(owner, (ingredientCount.get(owner) ?? 0) + 1);
		own(owned.ingredient, owner, id);
		if (producerOf.has(id)) {
			intermediateCount.set(owner, (intermediateCount.get(owner) ?? 0) + 1);
			const ids = gathered.get(owner);
			if (ids) ids.push(id);
			else gathered.set(owner, [id]);
		}
	}
	const cookwareCount = new Map<number, number>();
	for (const id of registry.cookware.keys()) {
		const owner = resolveOwner(cookwareOwner.get(id));
		if (owner === -1) continue;
		cookwareCount.set(owner, (cookwareCount.get(owner) ?? 0) + 1);
		own(owned.cookware, owner, id);
	}

	const result: SectionMiseEnPlace[] = [];
	sections.forEach((sec, idx) => {
		const items: MiseEnPlaceItem[] = [];
		const ingredients = ingredientCount.get(idx) ?? 0;
		if (ingredients > 0) {
			const intermediates = intermediateCount.get(idx) ?? 0;
			items.push({
				kind: "gather",
				target: "ingredient",
				count: ingredients,
				duration: ingredients * 1,
				...(intermediates > 0 && { intermediates }),
			});
		}
		const cookware = cookwareCount.get(idx) ?? 0;
		if (cookware > 0) {
			items.push({
				kind: "gather",
				target: "cookware",
				count: cookware,
				duration: cookware * 1,
			});
		}

		const prepared = new Map<
			string,
			{ type: "ingredient" | "cookware"; id: string; duration: number }
		>();
		for (const step of sec.steps) {
			if (step.type !== "step" || !step.content) continue;
			for (const c of step.content) {
				const prep = countPrep(c);
				if (prep.duration <= 0 || !prep.id) continue;
				// A preparation can sit on cookware too (e.g. a greased pan). The
				// section's cookware list says so; the registry is only the
				// fallback for a usage without an id, and an ingredient and a
				// piece of cookware sharing a name stay two separate entries.
				const type =
					prep.usage && usageIdOf(prep.usage) !== undefined
						? tokenKind(prep.usage, sec) === "cookware"
							? "cookware"
							: "ingredient"
						: !registry.ingredients.has(prep.id) &&
								registry.cookware.has(prep.id)
							? "cookware"
							: "ingredient";
				const key = `${type}:${prep.id}`;
				const entry = prepared.get(key);
				if (entry) entry.duration += prep.duration;
				else prepared.set(key, { type, id: prep.id, duration: prep.duration });
			}
		}
		for (const { type, id, duration } of prepared.values()) {
			items.push({
				kind: "prepare",
				ref: { type, id },
				duration,
				...(type === "ingredient" &&
					producerOf.has(id) && { intermediate: true as const }),
			});
		}

		if (items.length > 0) {
			result.push({
				section: idx,
				duration: sumDuration(items),
				items,
			});
		}
	});
	return { entries: result, producers: producerOf, gathered, owned };
}
