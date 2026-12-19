import { slugify, cleanObject } from "./utils";
import { applyScale } from "./scale";
import { processSections } from "./processor";
import { generateShoppingList } from "./shopping";
import { KITCHEN_VERSION } from "./version";
import { RecipeRegistry } from "./registry";
import type { RecipeAST } from "@gram-lang/parser";
import type { CompilationResult, ProcessedSection, Usage } from "./types";
import { pushWarning, WarningCode } from "./warnings";
import {
	deprecatedFrontmatterKeysIn,
	invalidFrontmatterValuesIn,
} from "./frontmatter";

import { InvalidFactorError } from "./scale/types";

export interface CompilerOptions {
	/** Multiplies every scalable quantity. A positive, finite number; 1 when absent. */
	scaleFactor?: number;
}

/**
 * Checks the options a caller passes to `compile` and keeps only the known
 * keys. A `scaleFactor` that is not a positive, finite number throws
 * `InvalidFactorError`, the same error the scaler raises.
 */
function checkCompilerOptions(
	raw: CompilerOptions | undefined,
): CompilerOptions {
	const scaleFactor = raw?.scaleFactor;
	if (scaleFactor === undefined) return {};
	if (
		typeof scaleFactor !== "number" ||
		!Number.isFinite(scaleFactor) ||
		scaleFactor <= 0
	)
		throw new InvalidFactorError(scaleFactor);
	return { scaleFactor };
}

/** Main entry point of the Gram compiler. */
export function compile(
	ast: RecipeAST,
	rawOptions?: CompilerOptions,
): CompilationResult {
	const options = checkCompilerOptions(rawOptions);
	if (ast.type !== "Recipe") throw new Error("Compiler expects Recipe AST");

	const registry = new RecipeRegistry();
	warnDeprecatedFrontmatterKeys(ast.meta, registry);
	warnInvalidFrontmatterValues(ast.meta, registry);
	warnUnreadFrontmatter(ast.unreadFrontmatter, registry);

	const resultPayload = processSections(
		ast.children,
		registry,
		options,
		ast.imports,
	);
	const sections = resultPayload.sections;

	keepOneBakersReference(sections, registry);

	const shopping_list = generateShoppingList(sections, registry, options);

	const globalCookware = recipeCookware(sections);

	// Frontmatter's `title` is conventionally a plain string; Meta's type
	// (string | string[], see parser finding I3(3)) is wider only because
	// other frontmatter keys (e.g. `tags`) can be lists.
	const titleValue = ast.meta.title;
	const title = typeof titleValue === "string" ? titleValue : null;

	const result: CompilationResult = {
		generator: `@gram-lang/kitchen@${KITCHEN_VERSION}`,
		title,
		slug: title ? slugify(title) : null,
		// Cloned defensively: compile() must never mutate the caller's AST,
		// since applyScale (and future in-place enrichers) writes to `meta`.
		meta: { ...ast.meta },
		registry: registry.toPlainObject(),
		shopping_list,
		cookware: globalCookware,
		sections,
		warnings: registry.warnings,
		metrics: (() => {
			const prepRes = resultPayload.preparation;
			// @remove-in: 2.0.0 [kitchen-metrics-times, kitchen-metrics-active-time, kitchen-metrics-breakdowns]
			return {
				totalTime:
					prepRes.total +
					resultPayload.metrics.idleTime +
					resultPayload.metrics.activeTime,
				totalBreakdown: resultPayload.metrics.totalBreakdown,
				idleTime: resultPayload.metrics.idleTime,
				activeTime: resultPayload.metrics.activeTime,
				activeBreakdown: resultPayload.metrics.activeBreakdown,
				preparationTime: prepRes.total,
				prepBreakdown: prepRes.breakdown,
			};
		})(),
		miseEnPlace: resultPayload.miseEnPlace,
		tasks: resultPayload.tasks,
		schedule: resultPayload.schedule,
	};

	const scaled =
		options.scaleFactor && options.scaleFactor !== 1
			? applyScale(result, options.scaleFactor)
			: result;

	// cleanObject only prunes null/undefined fields — the shape stays
	// CompilationResult, just with those keys absent instead of null.
	return cleanObject(scaled) as CompilationResult;
}

/**
 * A deprecated frontmatter key (`servings`, `yield`, `yields`) is still read
 * by the HTML recipe, but flagged so the author moves to its canonical key,
 * even when that key is written too (it wins, the old one is then dead).
 * No `loc`: the AST does not keep where a key was written; the language
 * server finds its line from `data.key`. The frontmatter of an imported
 * module is checked by `@gram-lang/modules`, on the `@use` line.
 */
function warnDeprecatedFrontmatterKeys(
	meta: RecipeAST["meta"],
	registry: RecipeRegistry,
): void {
	// @remove-in: 2.0.0 [frontmatter-servings-yield]
	for (const payload of deprecatedFrontmatterKeysIn(meta)) {
		pushWarning(registry, WarningCode.DEPRECATED_FRONTMATTER_KEY, payload);
	}
}

/**
 * A canonical frontmatter key whose value Gram cannot read (`portions:
 * quatre`, `portions: 6 à 7`): the value stays as written, the strict
 * readers of `frontmatter.ts` decide, the same ones format 2 types the
 * meta with. Format 1 is unchanged (scaling and nutrition still read a
 * leading number with `parseFloat`). No `loc`, as for a deprecated key.
 */
function warnInvalidFrontmatterValues(
	meta: RecipeAST["meta"],
	registry: RecipeRegistry,
): void {
	for (const payload of invalidFrontmatterValuesIn(meta)) {
		pushWarning(registry, WarningCode.INVALID_FRONTMATTER_VALUE, payload);
	}
}

/**
 * A part of the frontmatter the parser left out of `meta` (#383, #400,
 * #453), on the lines that hold it. The frontmatter of an imported module
 * is checked by `@gram-lang/modules`, on the `@use` line.
 */
function warnUnreadFrontmatter(
	unread: RecipeAST["unreadFrontmatter"],
	registry: RecipeRegistry,
): void {
	for (const { kind, loc } of unread ?? []) {
		pushWarning(registry, WarningCode.UNREAD_FRONTMATTER_LINE, { kind, loc });
	}
}

/**
 * A recipe has one baker's-percentage base (`*`). The first ingredient
 * marked keeps it; another ingredient marked too loses its `*` with a
 * MULTIPLE_BAKERS_PERCENTAGE warning, before the shopping list carries the
 * marks on, so the analyzer finds a single base. The same ingredient marked
 * again is the same base: nothing to say.
 */
function keepOneBakersReference(
	sections: ProcessedSection[],
	registry: RecipeRegistry,
): void {
	let referenceId: string | null = null;
	const warned = new Set<string>();
	for (const sec of sections) {
		for (const ing of sec.ingredients) {
			if (!ing.modifiers?.includes("bakers_percentage")) continue;
			if (referenceId === null || referenceId === ing.id) {
				referenceId = ing.id;
				continue;
			}
			ing.modifiers = ing.modifiers.filter((m) => m !== "bakers_percentage");
			if (ing.modifiers.length === 0) delete ing.modifiers;
			if (warned.has(ing.id)) continue;
			warned.add(ing.id);
			pushWarning(registry, WarningCode.MULTIPLE_BAKERS_PERCENTAGE, {
				item: ing.name ?? ing.id,
				reference: registry.ingredients.get(referenceId)?.name ?? referenceId,
			});
		}
	}
}

/**
 * The recipe's cookware list names each piece of cookware once: `#pan` used
 * in three steps is one pan. Merged mentions keep the largest count
 * (`#bowl{2}` then `#bowl{3}`: three bowls, a mention without a count being
 * one), the first mention's place in the list, and `optional` only when
 * every mention is, like a shopping entry (#401). A repeated alternative
 * (`#pan|#wok`) is listed once too, apart from a plain `#pan`. A section's
 * own `cookware` keeps one entry per mention, like its `ingredients`.
 */
function recipeCookware(sections: ProcessedSection[]): Usage[] {
	return recipeCookwareGroups(sections).map(({ entry }) => entry);
}

/**
 * The entries of the recipe's cookware list, each with every mention it
 * merges (`recipeCookware`): the format 2 projection lists them all
 * (`usageIds`). Internal: not exported from the package.
 */
export function recipeCookwareGroups(
	sections: ProcessedSection[],
): { entry: Usage; mentions: Usage[] }[] {
	const merged = new Map<string, { entry: Usage; mentions: Usage[] }>();
	for (const sec of sections) {
		for (const cw of sec.cookware) {
			if (cw.modifiers?.includes("reference")) continue;
			const key =
				cw.type === "alternative"
					? `alternative:${(cw.options ?? [])
							.map((o) =>
								typeof o === "object" && "id" in o ? o.id : String(o),
							)
							.join("|")}`
					: `cookware:${cw.id}`;
			const seen = merged.get(key);
			if (!seen) {
				merged.set(key, { entry: cw, mentions: [cw] });
				continue;
			}
			seen.mentions.push(cw);
			if (cw.type !== "alternative" && count(cw) > count(seen.entry))
				seen.entry = cw;
		}
	}
	return [...merged.values()].map(({ entry, mentions }) => {
		if (mentions.length === 1 || entry.type === "alternative")
			return { entry, mentions };
		// A copy: the section's entry and the step's token share the mention.
		const copy: Usage = { ...entry };
		const optional = mentions.every((m) => m.modifiers?.includes("optional"));
		if (!optional && copy.modifiers?.includes("optional")) {
			copy.modifiers = copy.modifiers.filter((m) => m !== "optional");
			if (copy.modifiers.length === 0) delete copy.modifiers;
		}
		return { entry: copy, mentions };
	});
}

/** A cookware mention's count: one without a count, none if not a number. */
function count(cw: Usage): number {
	if (cw.qty === undefined) return 1;
	return typeof cw.qty === "number" ? cw.qty : Number.NaN;
}
