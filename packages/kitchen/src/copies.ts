import { isUsage } from "./token-kind";
import type { ProcessedSection, StepToken, Usage } from "./types";
import { usageIdOf } from "./usage-id";

// Until 2.0, a mention is written twice in a compiled result: in its
// section's list and in the step that mentions it (`cleanObject` makes them
// two objects). A pass that changes a mention reaches both through here. In
// 2.0, step tokens point at their mention by `usageId` and this goes away.

/** A mention of a section and every copy of it. Since 1.7.0. */
export interface MentionCopies {
	usageId: string;
	/**
	 * The section's entry first (its ingredients, its cookware, an
	 * alternative's options), then each copy in the steps, in order. Never the
	 * same object twice: inside `compile`, before the result is cloned, a
	 * mention has only one.
	 */
	copies: Usage[];
}

/**
 * Every mention of a section with its copies, paired by `usageId`: those of
 * its lists first, in their order, then those written only in its steps
 * (`@&flour` without an amount). A section is enough, any `ProcessedSection`
 * of a compiled or analyzed result. Since 1.7.0.
 */
export function mentionCopies(section: ProcessedSection): MentionCopies[] {
	const byId = new Map<string, MentionCopies>();
	const add = (token: StepToken) => {
		if (!isUsage(token)) return;
		if (token.type === "alternative") {
			for (const option of token.options ?? []) add(option);
			return;
		}
		const usageId = usageIdOf(token);
		if (usageId === undefined) return;
		let mention = byId.get(usageId);
		if (!mention) {
			mention = { usageId, copies: [] };
			byId.set(usageId, mention);
		}
		if (!mention.copies.includes(token)) mention.copies.push(token);
	};
	for (const item of section.ingredients) add(item);
	for (const item of section.cookware) add(item);
	for (const step of section.steps) {
		if (step.type !== "step") continue;
		for (const token of step.content) add(token);
	}
	return [...byId.values()];
}

/**
 * Makes every copy of a mention equal to its first, the section's entry:
 * same fields, in the same order, none shared between copies. Since 1.7.0.
 */
export function alignCopies(mention: MentionCopies): void {
	const [first, ...rest] = mention.copies;
	if (!first) return;
	const source = first as unknown as Record<string, unknown>;
	const keys = Object.keys(source);
	for (const copy of rest) {
		const target = copy as unknown as Record<string, unknown>;
		// Fields rebuilt only when they differ from the first's, in name or
		// order; otherwise their values are written in place.
		if (!sameKeys(Object.keys(target), keys)) {
			for (const key of Object.keys(target)) delete target[key];
		}
		for (const key of keys) target[key] = cloneData(source[key]);
	}
}

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((key, i) => key === b[i]);
}

// A mention holds JSON data only (numbers, strings, plain objects, arrays):
// copied by hand, faster than `structuredClone` on such small values.
function cloneData(value: unknown): unknown {
	if (value === null || typeof value !== "object") return value;
	if (Array.isArray(value)) return value.map(cloneData);
	const out: Record<string, unknown> = {};
	for (const [key, item] of Object.entries(value)) out[key] = cloneData(item);
	return out;
}
