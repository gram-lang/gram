import { describe, it, expect } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "@gram-lang/kitchen";
import { analyze } from "../src/index";
import type { IngredientData } from "../src/types";

// A shopping entry reports the method its mentions were weighed with, the
// same one the section gives them; only mentions weighed in different ways
// fall back to the summary (`relative`, `estimate` or `physical`).
const database = {
	flour: { name: "flour", physical: { density: 0.55 } },
	egg: { name: "egg", physical: { unit_weight: 50 } },
	sugar: { name: "sugar", physical: { density: 0.85 } },
	lemon: { name: "lemon", physical: { unit_weight: 60 } },
	"lemon-zest": { name: "lemon zest", physical: { density: 0.4 } },
	"lemon-juice": { name: "lemon juice", physical: { density: 1.03 } },
} as unknown as Record<string, IngredientData>;

const run = (body: string) =>
	analyze(compile(getAST(`## Dough\n\n${body}\n`)), database).result;

const method = (items: Array<{ id?: string }>, id: string) =>
	(items.find((i) => i.id === id) as { conversionMethod?: string })
		?.conversionMethod;

describe("shopping list conversionMethod", () => {
	it("keeps the method of the section when every mention shares it", () => {
		const result = run("Mix @flour{2 cup} with @egg{2}.\n\nAdd @flour{1 cup}.");
		const section = result.sections[0]!.ingredients;
		expect(method(section, "flour")).toBe("density");
		expect(method(section, "egg")).toBe("unit_weight");
		expect(method(result.shopping_list, "flour")).toBe("density");
		expect(method(result.shopping_list, "egg")).toBe("unit_weight");
	});

	it("keeps physical for a mass written in grams", () => {
		const result = run("Add @sugar{10 g}.");
		expect(method(result.shopping_list, "sugar")).toBe("physical");
	});

	it("keeps the shared method of a composite's parts", () => {
		const result = run(
			"Grate @lemon zest{1 tbsp}<@lemon.\n\nSqueeze @lemon juice{2 tbsp}<@lemon{2}.",
		);
		expect(method(result.shopping_list, "lemon")).toBe("density");
	});

	it("falls back to estimate when a composite's parts were weighed differently", () => {
		const result = run(
			"Grate @lemon zest{5 g}<@lemon.\n\nSqueeze @lemon juice{2 tbsp}<@lemon{2}.",
		);
		expect(method(result.shopping_list, "lemon")).toBe("estimate");
	});
});
