import { describe, it, expect } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile, WarningCode, warningTemplates } from "@gram-lang/kitchen";
import { analyze } from "../src/index";
import type { IngredientData } from "../src/types";

// Regression test for the audit (2026-07-22, analyzer finding I1/§5(c)):
// `node.type === "ingredient"` was always false (kitchen never sets `.type`
// on a plain ingredient token), so Baker's Percentage was silently computed
// for `sections[].ingredients` and `shopping_list` but never propagated to
// the same ingredient's inline mention inside step text — a badge the
// renderer is fully able to display, just never received the data for.

const database: Record<string, IngredientData> = {
	flour: { name: "Flour", physical: { density: 1 } },
	water: { name: "Water", physical: { density: 1 } },
};

describe("Baker's Percentage propagation to inline step mentions", () => {
	it("sets bakersPercentage on an ingredient's inline step-content token, not just its section/shopping-list entries", () => {
		const source = "## Section\n\nMix @*flour{200g} with @water{100g}.\n";
		const compiled = compile(getAST(source));
		const { result } = analyze(compiled, database, { enableBakersMath: true });

		const step = result.sections[0]!.steps[0] as any;
		const flourToken = step.content.find((c: any) => c && c.id === "flour");
		const waterToken = step.content.find((c: any) => c && c.id === "water");

		expect(flourToken.bakersPercentage).toBe(100);
		expect(waterToken.bakersPercentage).toBe(50);

		// Consistent with the section-level entry for the same ingredient.
		const sectionFlour = result.sections[0]!.ingredients.find(
			(i: any) => i.id === "flour",
		) as any;
		expect(sectionFlour.bakersPercentage).toBe(flourToken.bakersPercentage);
	});

	it("sets it on a reference's inline token too, like its section entry", () => {
		const source =
			"## Dough ->&dough\n\nMix @*flour{500g} and @water{300g}.\n\n## Final\n\nUse &dough{200g}.\n";
		const { result } = analyze(compile(getAST(source)), database, {
			enableBakersMath: true,
		});

		const final = result.sections[1]!;
		const entry = final.ingredients.find((i: any) => i.id === "dough") as any;
		const token = (final.steps[0] as any).content.find(
			(c: any) => c && c.id === "dough",
		);

		expect(entry.bakersPercentage).toBe(40);
		expect(token.bakersPercentage).toBe(40);
	});

	it("leaves an alternative's options without one, in the section and the steps", () => {
		const source =
			"## Section\n\nMix @*flour{500g} with @water{300g}|@milk{300g}.\n";
		const { result } = analyze(compile(getAST(source)), database, {
			enableBakersMath: true,
		});

		const sec = result.sections[0]!;
		const listed = sec.ingredients.find(
			(i: any) => i.type === "alternative",
		) as any;
		const inline = (sec.steps[0] as any).content.find(
			(c: any) => c && c.type === "alternative",
		);

		for (const group of [listed, inline]) {
			expect(group.options.length).toBe(2);
			for (const opt of group.options)
				expect(opt.bakersPercentage).toBeUndefined();
		}
	});
});

describe("Baker's Percentage warnings", () => {
	const warningOf = (source: string, bakersReference?: string) => {
		const { result } = analyze(compile(getAST(source)), database, {
			enableBakersMath: true,
			...(bakersReference !== undefined ? { bakersReference } : {}),
		});
		return result.warnings;
	};

	// The documented message (warningTemplates, read by allDiagnosticInfo())
	// is the one raised, and it names no surface's own option: the editor
	// and the playground show it as is.
	it("NO_BAKERS_REFERENCE says what happened, in the documented words", () => {
		const warning = warningOf(
			"## Section\n\nAdd @flour{200g}.\n",
			"nonexistent",
		).find((w) => w.code === WarningCode.NO_BAKERS_REFERENCE);
		expect(warning?.message).toBe(
			warningTemplates[WarningCode.NO_BAKERS_REFERENCE]({}),
		);
		expect(warning?.message).not.toContain("--");
	});

	it("INVALID_BAKERS_REFERENCE says what happened, in the documented words", () => {
		const warning = warningOf(
			"## Section\n\nMix @flour{200g} and @*water{70% @&flour}.\n",
		).find((w) => w.code === WarningCode.INVALID_BAKERS_REFERENCE);
		expect(warning?.item).toBe("Water");
		expect(warning?.message).toBe(
			warningTemplates[WarningCode.INVALID_BAKERS_REFERENCE]({
				item: "Water",
			}),
		);
	});
});
