import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "../src/index";
import type { Usage } from "../src/types";

// The recipe's cookware list names each piece of cookware once, however many
// steps use it; a section's own `cookware` keeps one entry per mention, like
// its `ingredients`.
function compiled(body: string, scaleFactor?: number) {
	const source = `---\ntitle: 'T'\n---\n\n${body}\n`;
	return compile(getAST(source), scaleFactor ? { scaleFactor } : undefined);
}

function ids(list: Usage[]): string[] {
	return list.map((cw) =>
		cw.type === "alternative"
			? (cw.options as Usage[]).map((o) => o.id).join("|")
			: cw.id,
	);
}

describe("recipe cookware list", () => {
	it("lists a piece of cookware used in several steps and sections once", () => {
		const result = compiled(
			"Heat #pan.\n\nWipe #pan, then #pan again.\n\n## Sauce\n\nUse #pan and #whisk.",
		);
		expect(ids(result.cookware)).toEqual(["pan", "whisk"]);
		// Each section still lists every mention.
		expect(ids(result.sections[0]?.cookware ?? [])).toEqual([
			"pan",
			"pan",
			"pan",
		]);
	});

	it("keeps the largest count of a piece of cookware", () => {
		const result = compiled("Use #bowl{2}.\n\nUse #bowl{3}, then #bowl.");
		expect(result.cookware).toHaveLength(1);
		expect(result.cookware[0]?.qty).toBe(3);
	});

	it("takes a mention without a count as one", () => {
		const result = compiled("Use #bowl.\n\nUse #bowl{2}.");
		expect(result.cookware[0]?.qty).toBe(2);
	});

	it("scales the merged count once", () => {
		const result = compiled("Use #bowl{2}.\n\nUse #bowl{3}.", 2);
		expect(result.cookware[0]?.qty).toBe(6);
	});

	it("is optional only when every mention is", () => {
		const optional = compiled("Use #?sieve.\n\nUse #?sieve.");
		expect(optional.cookware[0]?.modifiers).toEqual(["optional"]);
		const needed = compiled("Use #?sieve.\n\nUse #sieve.");
		expect(needed.cookware[0]?.modifiers ?? []).not.toContain("optional");
	});

	it("lists a repeated alternative once, apart from its options", () => {
		const result = compiled(
			"Use #pan|#wok.\n\nUse #pan|#wok again, then #pan.",
		);
		expect(ids(result.cookware)).toEqual(["pan|wok", "pan"]);
	});
});
