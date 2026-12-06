import { describe, expect, it } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import { analyze } from "../src/index";
import type { IngredientData } from "../src/types";

// #3: `c. à soupe` and `c. à café`, the spaced abbreviations of French blog
// recipes, weigh and add up like `càs` and `càc`.
describe("spaced French spoon abbreviations (#3)", () => {
	const database: Record<string, IngredientData> = {
		miel: { name: "Miel", physical: { density: 1.42 } },
	};
	const source = (unit: string) =>
		`---\ntitle: T\nlanguage: fr\n---\n\nAjouter @miel{1 càs}.\n\nPuis @miel{1 ${unit}}.\n`;
	const mass = (unit: string) => {
		const compiled = compile(getAST(source(unit)));
		const { result } = analyze(compiled, database, { lang: "fr" });
		const miel = result.shopping_list.find(
			(i) => "id" in i && i.id === "miel",
		) as { normalizedMass?: number } | undefined;
		return { warnings: compiled.warnings, mass: miel?.normalizedMass };
	};

	it("adds `c. à soupe` to `càs` in the shopping list", () => {
		const { warnings, mass: total } = mass("c. à soupe");
		expect(warnings).toEqual([]);
		expect(total).toBeCloseTo(mass("càs").mass ?? Number.NaN);
		expect(total).toBeGreaterThan(0);
	});

	it("weighs `c. à café` as a third of `c. à soupe`", () => {
		const tbsp = mass("c. à soupe").mass ?? Number.NaN;
		const tsp = mass("c. à café").mass ?? Number.NaN;
		// 1 càs + 1 càc against 1 càs + 1 càs.
		expect(tsp).toBeCloseTo((tbsp / 2) * (4 / 3));
	});
});
