import { describe, expect, it } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import { firstDifference, normalize, pathShape } from "../src/normalize";

/** What I6 compares: the two compilations, normalized. */
function meaningDiff(before: string, after: string): string | null {
	return firstDifference(
		normalize(compile(getAST(before))),
		normalize(compile(getAST(after))),
	);
}

const RECIPE = (body: string) => `---
title: Case
---

## Dough ->&Dough

${body}

## Bake

[Bake] Bake &Dough for ~Oven{20 min}.
`;

describe("normalize", () => {
	it("drops positions and source spellings, keeps meaning", () => {
		const a = {
			loc: { start: 1 },
			qty: { value: 160, text: "160.0" },
			raw: "160.0 g",
			qty2: 3,
		};
		const b = {
			loc: { start: 9 },
			qty: { value: 160, text: "160" },
			raw: "160 g",
			qty2: 3,
		};
		expect(firstDifference(normalize(a), normalize(b))).toBeNull();
		expect(firstDifference(normalize(a), normalize({ ...b, qty2: 4 }))).toBe(
			"$.qty2",
		);
	});

	// The suggestion quotes the source spelling, which rule 4 canonicalizes;
	// nothing else in it may differ.
	it("compares an INVALID_DURATION suggestion up to its trailing zeros only", () => {
		const warning = (suggestion: string) => ({
			code: "INVALID_DURATION",
			data: { suggestion },
		});
		const same = (a: string, b: string) =>
			firstDifference(normalize(warning(a)), normalize(warning(b)));
		expect(same("1.30 h", "1.3 h")).toBeNull();
		expect(same("2.0-3.50 min", "2-3.5 min")).toBeNull();
		expect(same("1.30 h", "1.3 min")).toBe("$.data.suggestion");
		expect(same("1.30 h", "13 h")).toBe("$.data.suggestion");
		// A fraction's terms keep their zeros (#286), and so does `1,000`.
		expect(same("1/5.0 h", "1/5 h")).toBe("$.data.suggestion");
		expect(same("1,000 h", "1 h")).toBe("$.data.suggestion");
		// Another code's suggestion is still compared as written.
		expect(
			firstDifference(
				normalize({ code: "OTHER", data: { suggestion: "1.30 h" } }),
				normalize({ code: "OTHER", data: { suggestion: "1.3 h" } }),
			),
		).toBe("$.data.suggestion");
	});

	// The formatter keeps an ingredient's case since #386: the case written
	// is the name a recipe shows, so a change of it is a change of meaning.
	it("sees a case change on an ingredient's name", () => {
		expect(
			meaningDiff(
				RECIPE("[Mix] Mix @Flour{200 g}."),
				RECIPE("[Mix] Mix @flour{200 g}."),
			),
		).not.toBeNull();
		expect(
			meaningDiff(
				RECIPE("[Mix] Mix @flour{200 g}.\n\n[Dust] Dust with &@Flour."),
				RECIPE("[Mix] Mix @flour{200 g}.\n\n[Dust] Dust with &@flour."),
			),
		).not.toBeNull();
	});

	// What the suggestion adds to the ingredient is still compared: its
	// alias, kept as written in the step's text and in `data.alias`.
	it("sees a case change on the alias an ALIAS_AFTER_BLANK quotes", () => {
		expect(
			meaningDiff(
				RECIPE("[Fry] Fry in @huile: D'olive{10ml}."),
				RECIPE("[Fry] Fry in @huile: d'olive{10ml}."),
			),
		).not.toBeNull();
	});

	// A formatter that changed the case of anything else would be buggy:
	// the oracle must see it (AUD-13).
	it("sees a case change on a cookware, a timer or a reference", () => {
		const base = RECIPE(
			"[Mix] Mix @flour{200 g} in a #Bowl{} for ~Mixer{2 min}.",
		);
		expect(
			meaningDiff(
				base,
				RECIPE("[Mix] Mix @flour{200 g} in a #bowl{} for ~Mixer{2 min}."),
			),
		).toBe("$.registry.cookware.bowl.name");
		expect(
			meaningDiff(
				base,
				RECIPE("[Mix] Mix @flour{200 g} in a #Bowl{} for ~mixer{2 min}."),
			),
		).toMatch(/^\$\.sections\[0\]\.steps\[0\]\.content\[\d+\]\.name$/);
		expect(
			meaningDiff(base, base.replace("Bake &Dough", "Bake &dough")),
		).toMatch(/\.name$/);
	});

	it("does not trim prose in the middle of a step", () => {
		expect(normalize(["Bake ", { id: "x" }, "now. "])).toEqual([
			"Bake ",
			{ id: "x" },
			"now.",
		]);
	});

	it("blanks indices and keeps the first segments for signatures", () => {
		expect(pathShape("$.sections[3].steps[0].content[2].raw")).toBe(
			"$.sections[].steps[]",
		);
	});
});
