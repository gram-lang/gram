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

// A mention written in this cookware list: the very object (inside kitchen,
// before the result is cloned) or a copy sharing its `usageId` (a step
// token and its section entry). Alternative options count: a group is
// never mixed, so a cookware group's options are all cookware.
function inCookware(usage: Usage, list: readonly StepToken[]): boolean {
	for (const item of list) {
		if (!isUsage(item)) continue;
		if (item === usage) return true;
		const id = usageIdOf(usage);
		if (id !== undefined && usageIdOf(item) === id) return true;
		if (item.type === "alternative" && inCookware(usage, item.options))
			return true;
	}
	return false;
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
