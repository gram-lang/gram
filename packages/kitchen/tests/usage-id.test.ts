import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "../src/core";
import { tokenKind } from "../src/token-kind";
import type { ProcessedStep, Usage } from "../src/types";

const SOURCE = `---
servings: 2
---

## Dough

Mix @flour{200 g} and @milk{20 cl} in a #bowl.

Add @butter{30 g}|@oil{2 tbsp} to the #pan.

## Finish

Pour @&dough{} into the #pan and add @flour{50 g}.
`;

type Json = Record<string, unknown>;

// Every object of the compiled JSON, wherever it sits.
function objects(value: unknown, out: Json[] = []): Json[] {
	if (Array.isArray(value)) for (const v of value) objects(v, out);
	else if (value && typeof value === "object") {
		out.push(value as Json);
		for (const v of Object.values(value)) objects(v, out);
	}
	return out;
}

// The compiled JSON as an older version wrote it: no `usageId` / `usageIds`.
function withoutPublicIds<T>(value: T): T {
	return JSON.parse(
		JSON.stringify(value, (k, v) =>
			k === "usageId" || k === "usageIds" ? undefined : v,
		),
	);
}

describe("usageId", () => {
	const result = compile(getAST(SOURCE));
	const all = objects(result);

	it("sits on every mention, next to _usageId, with the same value", () => {
		const mentions = all.filter((o) => "_usageId" in o || "usageId" in o);
		expect(mentions.length).toBeGreaterThan(0);
		for (const o of mentions) {
			expect(typeof o.usageId).toBe("string");
			expect(o.usageId).toBe(o._usageId as string);
		}
	});

	it("is listed as usageIds on every shopping entry that gathers mentions", () => {
		const entries = result.shopping_list as Json[];
		const withIds = entries.filter((e) => "_usageIds" in e || "usageIds" in e);
		expect(withIds.length).toBeGreaterThan(0);
		for (const e of withIds) {
			expect(e.usageIds).toEqual(e._usageIds as string[]);
			// Two arrays: mutating one never changes the other.
			expect(e.usageIds).not.toBe(e._usageIds);
		}
		const flour = entries.find((e) => e.id === "flour");
		expect(flour?.usageIds).toHaveLength(2);
	});

	it("ties a step token to its entry in the section", () => {
		const section = result.sections[0]!;
		const step = section.steps.find(
			(s): s is ProcessedStep => s.type === "step",
		)!;
		const flour = step.content.find(
			(t) => (t as Usage).id === "flour",
		) as Usage;
		const entry = section.ingredients.find(
			(i) => (i as Usage).usageId === flour.usageId,
		);
		expect(entry?.id).toBe("flour");
	});

	it("is read from _usageId when only the old name is there", () => {
		const legacy = withoutPublicIds(result);
		const section = legacy.sections[0]!;
		const pan = section.steps
			.filter((s): s is ProcessedStep => s.type === "step")
			.flatMap((s) => s.content)
			.find((t) => (t as Usage).id === "pan") as Usage;
		expect(pan.usageId).toBeUndefined();
		expect(tokenKind(pan, section)).toBe("cookware");
	});
});
