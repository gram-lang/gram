import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadModuleGraph } from "@gram-lang/modules";
import { EXAMPLE_DATABASE } from "./db";
import {
	type PlaygroundPipelineOptions,
	runPlaygroundPipeline,
} from "./pipeline";
import { createPlaygroundHost } from "./vfsHost";

const example = (file: string) =>
	readFileSync(
		join(import.meta.dir, "..", "..", "..", "public", "examples", file),
		"utf-8",
	);

const BASE =
	"---\ntitle: Pate\n---\n\n## Pate\n\nMix @flour{200g} with @butter{50g}.\n";

const graphOf = (files: Record<string, string>, entry = "/main.gram") =>
	loadModuleGraph(entry, createPlaygroundHost(new Map(Object.entries(files))));

const options = (
	extra: Partial<PlaygroundPipelineOptions> = {},
): PlaygroundPipelineOptions => ({
	db: EXAMPLE_DATABASE,
	stock: new Set(),
	compile: { scaleFactor: 1 },
	analyzer: {},
	scale: {
		targetId: null,
		targetQty: null,
		targetUnit: "",
		factorString: "100",
	},
	...extra,
});

const qtyOf = (
	recipe: { shopping_list?: { id: string; qty?: unknown }[] },
	id: string,
) => recipe.shopping_list?.find((item) => item.id === id)?.qty;

describe("the playground's pipeline", () => {
	it("reads the recipe in the language of its frontmatter", async () => {
		const graph = await graphOf({
			"/main.gram":
				"---\ntitle: Pâte\nlanguage: fr\n---\n\n## A\n\nMélanger @farine{200 g}.\n",
		});
		expect(runPlaygroundPipeline(graph, options()).recipeLanguage).toBe("fr");
	});

	it("has no recipe language without a frontmatter one: the interface's is the reader's, not the recipe's", async () => {
		const graph = await graphOf({
			"/main.gram": "## A\n\nMélanger @farine{200 g}.\n",
		});
		expect(
			runPlaygroundPipeline(graph, options()).recipeLanguage,
		).toBeUndefined();
	});

	it("finalizes the composition before the analysis, as every surface does", async () => {
		const graph = await graphOf({
			"/main.gram":
				'@use "./pate.gram" as { &pastry }\n\n## Montage\n\nFill with &pastry and @saffron{1g}.\n',
			"/pate.gram": BASE,
		});
		const codes = runPlaygroundPipeline(graph, options()).result.warnings.map(
			(w) => w.code,
		);
		// MODULE_EXPORT_NOT_FOUND only comes from the composition (compile()
		// does not raise it again): compile + compose first, then analyze.
		expect(codes).toContain("MODULE_EXPORT_NOT_FOUND");
		expect(codes).toContain("MISSING_INGREDIENT");
		expect(codes.indexOf("MODULE_EXPORT_NOT_FOUND")).toBeLessThan(
			codes.indexOf("MISSING_INGREDIENT"),
		);
	});

	it("scales by a percentage of the whole recipe", async () => {
		const graph = await graphOf({ "/main.gram": BASE });
		const run = runPlaygroundPipeline(
			graph,
			options({
				scale: {
					targetId: null,
					targetQty: null,
					targetUnit: "",
					factorString: "200",
				},
			}),
		);
		expect(run.scaleError).toBeUndefined();
		expect(qtyOf(run.result, "flour")).toBe(400);
	});

	it("scales by an ingredient and gives back the percentage it resolved to", async () => {
		const graph = await graphOf(
			{ "/empanadas.gram": example("empanadas.gram") },
			"/empanadas.gram",
		);
		const run = runPlaygroundPipeline(
			graph,
			options({
				scale: {
					targetId: "flour",
					targetQty: 550,
					targetUnit: "g",
					factorString: "100",
				},
			}),
		);
		expect(run.scaleError).toBeUndefined();
		expect(run.factorString).toBe("110");
		expect(qtyOf(run.result, "flour")).toBe(550);
	});

	it("keeps the recipe at scale 1 when the scale cannot be applied, and says why", async () => {
		const graph = await graphOf({ "/main.gram": BASE });
		const run = runPlaygroundPipeline(
			graph,
			options({
				scale: {
					targetId: "saffron",
					targetQty: 5,
					targetUnit: "g",
					factorString: "100",
				},
			}),
		);
		expect(run.scaleError).toContain('Ingredient "saffron" not found');
		expect(run.factorString).toBeUndefined();
		expect(qtyOf(run.result, "flour")).toBe(200);
	});
});
