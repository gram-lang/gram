import type { StepToken } from "./types";

/**
 * Whether a step reads a space between an element (an ingredient, a timer…)
 * and the token that follows it. The parser keeps no whitespace after an
 * element, so this rule rebuilds it, the same for every reader of a step:
 * the views of the renderer (format 1) and the format 2 projection.
 *
 * - Two elements in a row (`@flour{500 g} ~{1h}`) get a space.
 * - Text gets one, unless it is empty or starts with `.,!?:;)` or a blank,
 *   so "flour," never reads "flour ,".
 * - A comment brings its own (or none, before a footnote mark).
 *
 * Intentional: the rule does not know what was written, so `@egg{}s` reads
 * "egg s", `@a{}~{1h}` gets a space, `@salt{} ,` reads "salt," and several
 * blanks read as one. Format 2.0 will carry the blanks as written.
 */
export function spaceAfterElement(next: StepToken | undefined): boolean {
	if (next === undefined) return false;
	if (typeof next === "string")
		return next !== "" && !/^[.,!?:;)\s]/u.test(next);
	return next.type !== "comment";
}
