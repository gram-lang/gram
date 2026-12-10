import type { StepToken, Usage } from "./types";
import { usageIdOf } from "./usage-id";

/**
 * What a token of `step.content`, `section.ingredients` or `section.cookware`
 * is. `"text"` is a bare string of narration. Since 1.7.0.
 */
export type TokenKind =
	| "text"
	| "ingredient"
	| "cookware"
	| "reference"
	| "alternative"
	| "timer"
	| "temperature"
	| "checkpoint"
	| "comment"
	| "declaration";

/**
 * Where a token was found: a section of the compiled result is enough
 * (`ProcessedSection`). Only its cookware is read.
 */
export interface TokenKindContext {
	cookware: readonly Usage[];
}

/**
 * A mention of any kind: ingredient, cookware, reference or alternative.
 * An `id` alone is not enough: a declaration (`->&dough`) has one too.
 */
export function isUsage(token: StepToken | null | undefined): token is Usage {
	return (
		typeof token === "object" &&
		token !== null &&
		"id" in token &&
		token.type !== "declaration"
	);
}

// The mentions of a cookware list, by object and by `usageId`, alternative
// options included: a group is never mixed, so a cookware group's options
// are all cookware.
interface CookwareIndex {
	length: number;
	usages: Set<object>;
	ids: Set<string>;
}

// One index per list, built on first use: a view asks for the kind of every
// mention of a recipe against the cookware of the whole recipe, and a scan
// per mention made that quadratic. A list that grows (kitchen fills its
// lists while it compiles) is indexed again.
const cookwareIndexes = new WeakMap<readonly StepToken[], CookwareIndex>();

function cookwareIndexOf(list: readonly StepToken[]): CookwareIndex {
	const cached = cookwareIndexes.get(list);
	if (cached && cached.length === list.length) return cached;
	const index: CookwareIndex = {
		length: list.length,
		usages: new Set(),
		ids: new Set(),
	};
	const add = (items: readonly StepToken[]) => {
		for (const item of items) {
			if (!isUsage(item)) continue;
			index.usages.add(item);
			const id = usageIdOf(item);
			if (id !== undefined) index.ids.add(id);
			if (item.type === "alternative") add(item.options);
		}
	};
	add(list);
	cookwareIndexes.set(list, index);
	return index;
}

// A mention written in this cookware list: the very object (inside kitchen,
// before the result is cloned) or a copy sharing its `usageId` (a step
// token and its section entry).
function inCookware(usage: Usage, list: readonly StepToken[]): boolean {
	const index = cookwareIndexOf(list);
	if (index.usages.has(usage)) return true;
	const id = usageIdOf(usage);
	return id !== undefined && index.ids.has(id);
}

/**
 * The kind of a token. The section it belongs to is needed to tell an
 * ingredient from a piece of cookware: in 1.7 neither carries a `type`, and
 * an id says nothing either (`@pan{1}` and `#pan` both have the id `pan`).
 * Since 1.7.0; from 2.0, mentions carry their `type` and `section` becomes
 * optional.
 */
export function tokenKind(
	token: StepToken,
	section: TokenKindContext,
): TokenKind {
	if (typeof token === "string") return "text";
	if (token.type === undefined)
		return inCookware(token, section.cookware) ? "cookware" : "ingredient";
	return token.type;
}
