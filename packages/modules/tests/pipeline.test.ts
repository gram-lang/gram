import { describe, it, expect } from "bun:test";
import { applyScale, type CompilationResult } from "@gram-lang/kitchen";
import type { IngredientData } from "@gram-lang/analyzer";
import { loadModuleGraph } from "../src/graph";
import {
	compileComposedGraph,
	resolveRecipeLanguage,
	type CompileComposedGraphOptions,
} from "../src/pipeline";
import { createFakeHost } from "./fake-host";

const flour: IngredientData = {
	name: "Flour",
	nutrition: { calories: 364, protein: 10.3, carbs: 76.3, fat: 1.0 },
};
const butter: IngredientData = {
	name: "Butter",
	nutrition: { calories: 717, protein: 0.9, carbs: 0.1, fat: 81.1 },
};

const IMPORTER = `@use "./pate.gram" as &pate

## Montage

[Foncer] avec &pate{200g}.
`;
const PATE = "## Pastry ->&paton\n\nMix @flour{200g}.\n";

async function run(
	files: Record<string, string>,
	options: CompileComposedGraphOptions = {},
) {
	const graph = await loadModuleGraph("/recipe.gram", createFakeHost(files));
	return compileComposedGraph(graph, options);
}

function flourOf(result: CompilationResult) {
	return result.sections
		.flatMap((s) => s.ingredients)
		.find((i) => i.id === "flour");
}

describe("compileComposedGraph", () => {
	it("runs scale before finalizeComposed, and analyze on the finalized, scaled recipe", async () => {
		const seen: CompilationResult[] = [];
		const { compiled, analyzed } = await run(
			{ "/recipe.gram": IMPORTER, "/pate.gram": PATE },
			{
				db: { flour },
				analyzer: {},
				scale: (c) => {
					seen.push(c);
					return applyScale(c, 2);
				},
			},
		);

		expect(seen).toHaveLength(1);
		// Before finalizeComposed: no module tag yet.
		expect("modules" in seen[0]!).toBe(false);
		expect(seen[0]!.sections[0]).not.toHaveProperty("module");
		expect(flourOf(seen[0]!)?.qty).toBe(200);

		// Finalized after the scale.
		expect(compiled.modules?.map((m) => m.binding)).toEqual(["pate"]);
		expect(compiled.sections[0]?.module?.binding).toBe("pate");
		expect(flourOf(compiled)?.qty).toBe(400);

		// The analysis sees the scaled, finalized recipe and keeps its tags.
		expect(analyzed).not.toBeNull();
		expect(analyzed!.result.modules?.map((m) => m.binding)).toEqual(["pate"]);
		expect(analyzed!.result.sections[0]).toHaveProperty(
			"module.binding",
			"pate",
		);
		expect(analyzed!.result.metrics.totalMass).toBe(400);
	});

	it("keeps a throwing scale hook as scaleError and the recipe unscaled", async () => {
		const out = await run(
			{ "/recipe.gram": IMPORTER, "/pate.gram": PATE },
			{
				scale: () => {
					throw new Error("no such ingredient");
				},
			},
		);
		expect(out.scaleError).toBe("no such ingredient");
		expect(flourOf(out.compiled)?.qty).toBe(200);
	});

	it("does not analyze without analyzer options", async () => {
		const out = await run(
			{ "/recipe.gram": IMPORTER, "/pate.gram": PATE },
			{ db: { flour } },
		);
		expect(out.analyzed).toBeNull();
		expect(
			(
				await run(
					{ "/recipe.gram": IMPORTER, "/pate.gram": PATE },
					{ analyzer: null },
				)
			).analyzed,
		).toBeNull();
	});

	it("lets a real database entry win over a --stock binding of the same id", async () => {
		const db = { flour, butter };
		let scaleDb: Record<string, IngredientData> | undefined;
		const out = await run(
			{
				"/recipe.gram": `@use "./base.gram" as &butter

## Assemble

Use &butter{100g}.
`,
				"/base.gram": "## Base ->&paton\n\nMix @flour{200g}.\n",
			},
			{
				db,
				stock: new Set(["/base.gram"]),
				analyzer: {},
				scale: (c, d) => {
					scaleDb = d;
					return c;
				},
			},
		);

		// The stocked binding did produce a synthetic entry...
		expect(out.composed.syntheticIngredients.butter).toBeDefined();
		expect(out.usedStock).toEqual(new Set(["/base.gram"]));
		// ...but the database the hook and the analyzer get keeps the real one.
		expect(scaleDb).not.toBe(db);
		expect(scaleDb?.butter).toBe(butter);
		expect(out.analyzed!.result.metrics.nutrition?.per100g?.calories).toBe(717);
	});

	it("passes the caller's database by reference when no stocked import adds an entry (AUD-21)", async () => {
		const db = { flour };
		let scaleDb: Record<string, IngredientData> | undefined;
		const out = await run(
			{ "/recipe.gram": IMPORTER, "/pate.gram": PATE },
			{
				db,
				scale: (c, d) => {
					scaleDb = d;
					return c;
				},
			},
		);
		expect(out.composed.syntheticIngredients).toEqual({});
		expect(scaleDb).toBe(db);
	});

	it("resolves the recipe language from the frontmatter, then the fallback, then nothing", async () => {
		const plain = "## Pâte\n\nMix @flour{200g}.\n";
		const withFr = `---\nlanguage: fr\n---\n\n${plain}`;

		expect(
			(await run({ "/recipe.gram": withFr }, { recipeLanguageFallback: "en" }))
				.recipeLanguage,
		).toBe("fr");
		expect(
			(await run({ "/recipe.gram": plain }, { recipeLanguageFallback: "en" }))
				.recipeLanguage,
		).toBe("en");
		const none = await run({ "/recipe.gram": plain });
		expect(none.recipeLanguage).toBeUndefined();
		expect(none).not.toHaveProperty("recipeLanguage");
	});

	it("reads the language of the entry, not of an imported module", async () => {
		const out = await run(
			{
				"/recipe.gram": IMPORTER,
				"/pate.gram": `---\nlanguage: fr\n---\n\n${PATE}`,
			},
			{ recipeLanguageFallback: "en" },
		);
		expect(out.recipeLanguage).toBe("en");
	});
});

describe("resolveRecipeLanguage", () => {
	it("prefers a non-blank frontmatter language, trimmed", () => {
		expect(resolveRecipeLanguage({ language: " fr " }, "en")).toBe("fr");
		expect(resolveRecipeLanguage({ language: "  " }, "en")).toBe("en");
		expect(resolveRecipeLanguage({ language: 3 } as never, "en")).toBe("en");
		expect(resolveRecipeLanguage(undefined, "en")).toBe("en");
		expect(resolveRecipeLanguage({})).toBeUndefined();
	});
});
