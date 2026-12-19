import { describe, it, expect } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import type { SectionAST } from "@gram-lang/parser";
import { analyze } from "@gram-lang/analyzer";
import { loadModuleGraph } from "../src/graph";
import { composeRecipe, finalizeComposed } from "../src/compose";
import { createFakeHost } from "./fake-host";

const db = {};

async function build(
	files: Record<string, string>,
	entry = "/recipe.gram",
	stock?: Set<string>,
) {
	const host = createFakeHost(files);
	const graph = await loadModuleGraph(entry, host);
	const composed = composeRecipe(graph, { db, stock });
	const compiled = compile(composed.ast);
	const analyzed = analyze(compiled, {
		...db,
		...composed.syntheticIngredients,
	}).result;
	const result = finalizeComposed(analyzed, composed);
	return { result, composed, graph };
}

// End-to-end coverage of the module composer (Phases B-D of the
// module-imports RFC), driven entirely through the public pipeline
// (loadModuleGraph -> composeRecipe -> compile -> finalizeComposed) against
// an in-memory host — no real filesystem.

describe("composeRecipe end-to-end", () => {
	it("splices a default-bound module inline at scale factor 1", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

## Montage

[Foncer] avec &pate{200g}.
`,
			"/pate.gram": "## Pastry ->&paton\n\nMix @flour{200g}.\n",
		});

		expect(result.warnings.filter((w) => w.code.startsWith("MODULE"))).toEqual(
			[],
		);
		expect(result.sections).toHaveLength(2);
		expect(result.sections[0]?.title).toBe("Pastry");
		expect(result.sections[0]?.intermediate_preparation).toBe("pate");
		const flour = result.sections[0]?.ingredients.find((i) => i.id === "flour");
		expect(flour?.qty).toBe(200);
	});

	it("keeps an imported temperature's canonical Celsius value (1.7)", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

## Montage

[Foncer] avec &pate{400g}.
`,
			"/pate.gram":
				"## Pastry ->&paton\n\nMix @flour{200g}, then bake at ^oven{350-375°F}(fan).\n",
		});

		const temp = result.sections[0]?.steps[0]?.content.find(
			(c) =>
				typeof c === "object" &&
				c !== null &&
				"type" in c &&
				c.type === "temperature",
		);
		expect(temp).toMatchObject({
			name: "oven",
			unit: "°F",
			note: "fan",
			celsius: 183.61,
			celsiusRange: { min: 176.67, max: 190.56 },
		});
	});

	it("scales an imported module's ingredients by the derived factor", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

## Montage

[Foncer] avec &pate{400g}.
`,
			"/pate.gram": "## Pastry ->&paton\n\nMix @flour{200g}.\n",
		});

		const flour = result.sections[0]?.ingredients.find((i) => i.id === "flour");
		expect(flour?.qty).toBe(400);
	});

	it("splices destructured bindings and merges shared ingredients on the shopping list", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./oeufs.gram" as { &blancs, &jaunes }

## Dessert

Whisk &blancs{100g} and &jaunes{50g}. Also add @flour{100g}.
`,
			"/oeufs.gram": `## Blancs ->&blancs

Separate @egg{100g}.

## Jaunes ->&jaunes

Separate @egg{50g}.
`,
		});

		const eggItem = result.shopping_list.find(
			(i): i is { id: string; qty?: number } => "id" in i && i.id === "egg",
		);
		// 100g (blancs) + 50g (jaunes) from the module, merged onto one line.
		expect(eggItem?.qty).toBe(150);
	});

	it("flags a host section redeclaring an already-bound intermediate as a scope conflict", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

## Pate ->&pate

Mix @sugar{10g}.
`,
			"/pate.gram": "## Pastry ->&paton\n\nMix @flour{200g}.\n",
		});

		expect(result.warnings.map((w) => w.code)).toContain("SCOPE_CONFLICT");
	});

	it("reports MODULE_EXPORT_NOT_FOUND with a did-you-mean suggestion", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./oeufs.gram" as { &blanc }

## Dessert

Whisk &blanc{1}.
`,
			"/oeufs.gram": "## Blancs ->&blancs\n\nSeparate @egg{100g}.\n",
		});

		const w = result.warnings.find((x) => x.code === "MODULE_EXPORT_NOT_FOUND");
		expect(w).toBeDefined();
		expect(w?.message).toContain("blancs");
	});

	it("reports MODULE_EXPORT_NOT_FOUND with a re-export hint for a name declared but not exported by the module", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./sauce.gram" as { &bouillon }

## Dessert

Whisk &bouillon{1}.
`,
			"/sauce.gram": `## Sauce ->&sauce

Reduce @stock{200g}.

Mix @cream{100g}. ->&bouillon
`,
		});

		const w = result.warnings.find((x) => x.code === "MODULE_EXPORT_NOT_FOUND");
		expect(w).toBeDefined();
		expect(w?.message).toContain("isn't re-exported");
		expect(w?.message).toContain("-> &bouillon");
	});

	// RFC §F.3, non-regression #1 (§C.5 section barrier): a module with no
	// section headers at all must not spill its bare steps into the host's
	// own untitled section — the water's relative quantity must resolve
	// against the module's own flour, not the host's unrelated flour.
	it("does not let a module without sections contaminate the host's own untitled section", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

@flour{500g} for something else.

Use &pate{1}.
`,
			"/pate.gram": "Mix @flour{250g}.\n\n@water{70% @&flour}.\n",
		});

		// Regression guard: a module with no `->&` of its own has nothing for
		// the rename table to rename *from* (its default export's name is a
		// placeholder) — without synthesizing a real declaration first, the
		// host's own `&pate` reference silently never resolves.
		expect(result.warnings.map((w) => w.code)).not.toContain(
			"UNDEFINED_REFERENCE",
		);
		expect(result.sections).toHaveLength(2);
		expect(result.sections[0]?.intermediate_preparation).toBe("pate");
		const moduleSection = result.sections.find((s) =>
			s.ingredients.some((i) => i.formula),
		);
		const water = moduleSection?.ingredients.find((i) => i.id === "water");
		// 70% of the module's own 250g flour = 175, not 70% of the host's 500g.
		const waterQty = water?.qty;
		const waterValue =
			typeof waterQty === "number"
				? waterQty
				: (waterQty as { value?: number } | undefined)?.value;
		expect(waterValue).toBe(175);
	});

	it("does not raise a false CIRCULAR_REFERENCE across host/module sections", async () => {
		// Host: farine depends on eau. Module: eau depends on farine. Each
		// resolves fine within its own section; together they must not look
		// like a cycle (v0.0 preliminary fix, §C.5/§F.2).
		const { result } = await build({
			"/recipe.gram": `@use "./base.gram" as &base

## Host

@farine{50% &eau}.

Use &base{1}.
`,
			"/base.gram":
				"## Base ->&base\n\n@eau{70% @&farine}.\n\n@farine{100g}.\n",
		});

		expect(result.warnings.map((w) => w.code)).not.toContain(
			"CIRCULAR_REFERENCE",
		);
	});

	it("dedups a diamond dependency's ingredients onto one shopping-list line", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./b.gram" as &b
@use "./c.gram" as &c

## Assemble

Use &b{1} and &c{1}.
`,
			// b.gram and c.gram both bind their own import of d.gram to the
			// same local name "d" -- independently and legitimately, since
			// each is its own document with no idea the other exists. Their
			// two "d"s must not collide with each other: each gets renamed
			// again (b$d / c$d) the moment it's spliced further up, into the
			// host. Regression guard for a real bug: a collision-detection
			// set shared across the *whole* compose() call once flagged this
			// as a false SCOPE_CONFLICT before either had a chance to be
			// renamed into its final, non-colliding form.
			"/b.gram": '@use "./d.gram" as &d\n\n## B ->&b\n\nUse &d{1}.\n',
			"/c.gram": '@use "./d.gram" as &d\n\n## C ->&c\n\nUse &d{1}.\n',
			"/d.gram": "## D ->&d\n\nMix @flour{100g}.\n",
		});

		expect(result.warnings.map((w) => w.code)).not.toContain("SCOPE_CONFLICT");

		const flourLines = result.shopping_list.filter(
			(i) => "id" in i && i.id === "flour",
		);
		expect(flourLines).toHaveLength(1);
	});

	it("copies the leaf of a chain of diamonds 2^k times (no bound yet)", async () => {
		// Each level imports two modules that both import the next level:
		// every import is spliced inline, so the leaf is copied once per path
		// (2^k for k diamonds) and the section count roughly doubles per
		// level. Composition puts no bound on it (W5): this pins the growth
		// so a change of behavior shows up here.
		const chain = (k: number) => {
			const files: Record<string, string> = {
				[`/d${k}.gram`]: "## Leaf ->&leaf\n\nMix @flour{100g}.\n",
			};
			for (let i = k - 1; i >= 0; i--) {
				for (const side of ["l", "r"]) {
					files[`/${side}${i}.gram`] =
						`@use "./d${i + 1}.gram" as &next\n\n## ${side}${i} ->&${side}\n\nUse &next{1}.\n`;
				}
				const header = i === 0 ? "" : `->&d${i}`;
				files[i === 0 ? "/recipe.gram" : `/d${i}.gram`] =
					`@use "./l${i}.gram" as &l\n@use "./r${i}.gram" as &r\n\n## D${i} ${header}\n\nUse &l{1} and &r{1}.\n`;
			}
			return files;
		};
		const counts: [number, number, number][] = [];
		for (const k of [1, 2, 3, 4]) {
			const { composed } = await build(chain(k));
			const sections = composed.ast.children as SectionAST[];
			const leaves = sections.filter((s) => s.title === "Leaf").length;
			counts.push([k, leaves, sections.length]);
		}
		expect(counts).toEqual([
			[1, 2, 5],
			[2, 4, 13],
			[3, 8, 29],
			[4, 16, 61],
		]);
	});

	it("tags spliced sections and CompilationResult.modules with their origin", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

## Montage

Use &pate{1}.
`,
			"/pate.gram":
				"---\ntitle: Pate Sablee\n---\n## Pastry ->&paton\n\nMix @flour{200g}.\n",
		});

		expect(result.modules).toHaveLength(1);
		expect(result.modules?.[0]).toMatchObject({
			binding: "pate",
			uri: "/pate.gram",
			title: "Pate Sablee",
		});
		expect(result.sections[0]?.module).toEqual({
			binding: "pate",
			uri: "/pate.gram",
			title: "Pate Sablee",
			mode: "inline",
		});
		expect(result.sections[1]?.module).toBeUndefined();
	});

	it("registers an unresolved import as a degraded intermediate instead of crashing", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./missing.gram" as &m

## Section

Use &m{100g}.
`,
		});

		// Both graph loading (loadModuleGraph) and kitchen's own §C.4 degraded
		// path independently notice the same missing file — deduped down to
		// one, not surfaced as two errors for one root cause.
		const notFound = result.warnings.filter(
			(w) => w.code === "MODULE_NOT_FOUND",
		);
		expect(notFound).toHaveLength(1);
		expect(notFound[0]?.message).toContain("./missing.gram");
		expect(result.warnings.map((w) => w.code)).not.toContain(
			"UNDEFINED_REFERENCE",
		);
	});

	// Refused before resolution, these imports never reached `record.imports`:
	// their binding was dropped and each use cascaded into UNDEFINED_REFERENCE.
	it.each([
		["/bases/pate.gram", "MODULE_SPECIFIER_INVALID"],
		["https://example.com/pate.gram", "MODULE_SCHEME_UNSUPPORTED"],
		["./sub\\pate.gram", "MODULE_SPECIFIER_INVALID"],
	])("keeps the binding of an import refused as %p", async (specifier, code) => {
		const { result, composed } = await build({
			"/recipe.gram": `@use "${specifier}" as &pate

## Section

Use &pate{100g}.

Then &pate{50g} again.
`,
		});

		const codes = result.warnings.map((w) => w.code);
		expect(codes).toContain(code);
		expect(codes).toContain("MODULE_NOT_FOUND");
		expect(codes).not.toContain("UNDEFINED_REFERENCE");
		expect(composed.ast.imports.map((d) => d.specifier)).toEqual([specifier]);
	});

	it("keeps refused and resolved imports in source order", async () => {
		const { composed } = await build({
			"/recipe.gram": `@use "https://example.com/a.gram" as &a
@use "./missing.gram" as &m
@use "/abs.gram" as &b

## Section

Use &a{1}, &m{1} and &b{1}.
`,
		});
		expect(composed.ast.imports.map((d) => d.specifier)).toEqual([
			"https://example.com/a.gram",
			"./missing.gram",
			"/abs.gram",
		]);
	});
});

describe("composeRecipe: stock mode (module-imports RFC, stock/retro-planning redesign)", () => {
	it("splices no section at all for a stocked import — zero timeline cost, one shopping-list leaf", async () => {
		const { result } = await build(
			{
				"/recipe.gram": `@use "./pate.gram" as &pate

## Montage

Use &pate{200g}.
`,
				"/pate.gram":
					"---\ntitle: Pate\n---\n\n## Pastry\n\nMix @flour{150g} with @butter{50g} for ~{10min}, then leave to rest ~_{45min}.\n",
			},
			"/recipe.gram",
			new Set(["/pate.gram"]),
		);

		expect(result.warnings.filter((w) => w.code.startsWith("MODULE"))).toEqual(
			[],
		);
		// Only the host's own section — no synthesized or spliced section for
		// the base at all.
		expect(result.sections).toHaveLength(1);
		expect(result.sections[0]?.title).toBe("Montage");

		// The module's own ingredients don't leak into the section's own
		// registered ingredients (nothing was spliced)...
		const flour = result.sections[0]?.ingredients.find((i) => i.id === "flour");
		expect(flour).toBeUndefined();

		// ...but the binding collapses to one purchasable shopping-list leaf.
		const pateLine = result.shopping_list.find(
			(i) => "id" in i && i.id === "pate",
		);
		expect(pateLine).toBeDefined();
		expect(
			result.shopping_list.find((i) => "id" in i && i.id === "flour"),
		).toBeUndefined();
	});

	it("still counts the stocked base's own real mass/nutrition toward the host's totals", async () => {
		// A real database is needed here (unlike the shared empty `db` other
		// tests in this file use) — the synthetic ingredient is only built once
		// `depAnalyzed.metrics.nutrition?.total` is non-empty and the base has
		// some measurable mass, which requires the module's own ingredients to
		// actually resolve against something.
		const richDb = {
			flour: {
				name: "Flour",
				nutrition: { calories: 364, protein: 10.3, carbs: 76.3, fat: 1.0 },
			},
			butter: {
				name: "Butter",
				nutrition: { calories: 717, protein: 0.9, carbs: 0.1, fat: 81.1 },
			},
		};
		const files = {
			"/recipe.gram": `@use "./pate.gram" as &pate

## Montage

Use &pate{200g}.
`,
			"/pate.gram":
				"---\ntitle: Pate\n---\n\n## Pastry\n\nMix @flour{150g} with @butter{50g}.\n",
		};
		const host = createFakeHost(files);
		const graph = await loadModuleGraph("/recipe.gram", host);
		const composed = composeRecipe(graph, {
			db: richDb,
			stock: new Set(["/pate.gram"]),
		});

		// Sourced from the module's own real composition, not a black-box guess.
		expect(composed.syntheticIngredients.pate?.physical?.unit_weight).toBe(200);

		// Stocking an import must not change what the recipe *is* — its total
		// nutrition has to match what inlining the same base (unstocked) and
		// scaling it to the same 200g would have produced, up to the one
		// rounding step a stocked import's own `per100g` round-trip adds
		// (representing a whole sub-module as one ingredient forces its
		// nutrition through an intermediate per-100g rounding the inline path
		// never takes). Regression guard for a much larger version of that
		// same drift, where the synthetic profile was normalized against
		// `accountedMass` (the base's own known-ingredient mass) rather than
		// its full `totalMass` — multiple percentage points off as soon as a
		// base ingredient had no database entry, not just a rounding unit.
		const compiled = compile(composed.ast);
		const analyzed = analyze(compiled, {
			...richDb,
			...composed.syntheticIngredients,
		}).result;
		const stockedTotal = finalizeComposed(analyzed, composed).metrics.nutrition
			?.total;

		const inlineGraph = await loadModuleGraph(
			"/recipe.gram",
			createFakeHost(files),
		);
		const inlineComposed = composeRecipe(inlineGraph, { db: richDb });
		const inlineCompiled = compile(inlineComposed.ast);
		const inlineAnalyzed = analyze(inlineCompiled, richDb).result;
		const inlineTotal = finalizeComposed(inlineAnalyzed, inlineComposed).metrics
			.nutrition?.total;

		expect(stockedTotal).toBeDefined();
		expect(inlineTotal).toBeDefined();
		for (const [key, expected] of Object.entries(inlineTotal ?? {})) {
			const actual = (stockedTotal as Record<string, number>)[key];
			expect(Math.abs(actual - expected)).toBeLessThanOrEqual(
				Math.max(1, expected * 0.01),
			);
		}
	});

	it("warns and shares the blended module nutrition profile on a stocked destructured import", async () => {
		const { result, composed } = await build(
			{
				"/recipe.gram": `@use "./oeufs.gram" as { &blancs, &jaunes }

## Dessert

Whisk &blancs{100g} and &jaunes{50g}.
`,
				"/oeufs.gram": `## Blancs ->&blancs

Separate @egg{100g}.

## Jaunes ->&jaunes

Separate @egg{50g}.
`,
			},
			"/recipe.gram",
			new Set(["/oeufs.gram"]),
		);

		expect(result.warnings.map((w) => w.code)).toContain(
			"STOCKED_DESTRUCTURED_NUTRITION_BLENDED",
		);
		// No splice at all, for either binding.
		expect(result.sections).toHaveLength(1);
		// "Blended" means the two bindings share the same whole-module
		// nutrition profile — `name` legitimately differs (each keeps its own
		// local binding name for display), so compare `.nutrition` alone
		// rather than the whole synthetic entry.
		expect(composed.syntheticIngredients.blancs?.nutrition).toEqual(
			composed.syntheticIngredients.jaunes?.nutrition,
		);
	});

	it("warns and ignores retro-planning combined with stock — nothing left to schedule", async () => {
		const { result } = await build(
			{
				"/recipe.gram": `@use "./pate.gram" as &pate ~{-2d}

## Montage

Use &pate{200g}.
`,
				"/pate.gram":
					"---\ntitle: Pate\n---\n\n## Pastry\n\nMix @flour{150g}.\n",
			},
			"/recipe.gram",
			new Set(["/pate.gram"]),
		);

		expect(result.warnings.map((w) => w.code)).toContain(
			"STOCKED_RETRO_PLANNING_IGNORED",
		);
		expect(result.sections).toHaveLength(1);
	});
});

describe("composeRecipe: warning coverage (test hardening plan, §1)", () => {
	it("reports a deprecated frontmatter key of a module on its @use line", async () => {
		const source = `@use "./pate.gram" as &pate

## Montage

Use &pate{200g}.
`;
		const { result } = await build({
			"/recipe.gram": source,
			"/pate.gram":
				"---\ntitle: Pate\nservings: 4\n---\n\n## Pastry ->&pate\n\nMix @flour{150g}.\n",
		});

		const w = result.warnings.filter(
			(x) => x.code === "DEPRECATED_FRONTMATTER_KEY",
		);
		expect(w).toHaveLength(1);
		expect(w[0]?.data).toEqual({
			key: "servings",
			suggestion: "portions",
			specifier: "./pate.gram",
		});
		expect(w[0]?.message).toContain('of module "./pate.gram"');
		expect(w[0]?.loc?.uri).toBe("/recipe.gram");
		expect(source.slice(w[0]?.loc?.start, w[0]?.loc?.end)).toStartWith(
			'@use "./pate.gram"',
		);
	});

	it("anchors a transitive module's deprecated key in the file that imports it", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./b.gram" as &b

## Montage

Use &b{200g}.
`,
			"/b.gram": `@use "./c.gram" as &c

## B ->&b

Use &c{100g}.
`,
			"/c.gram": "---\nyield: 1 jar\n---\n\n## C ->&c\n\nMix @sugar{100g}.\n",
		});

		const w = result.warnings.filter(
			(x) => x.code === "DEPRECATED_FRONTMATTER_KEY",
		);
		expect(w.map((x) => [x.data?.specifier, x.loc?.uri])).toEqual([
			["./c.gram", "/b.gram"],
		]);
	});

	it("says nothing about a module whose frontmatter is canonical", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

## Montage

Use &pate{200g}.
`,
			"/pate.gram":
				"---\ntitle: Pate\nportions: 4\n---\n\n## Pastry ->&pate\n\nMix @flour{150g}.\n",
		});
		expect(
			result.warnings.filter((x) => x.code === "DEPRECATED_FRONTMATTER_KEY"),
		).toEqual([]);
	});

	it("reports a module's frontmatter value Gram cannot read on its @use line", async () => {
		const source = `@use "./pate.gram" as &pate

## Montage

Use &pate{200g}.
`;
		const { result } = await build({
			"/recipe.gram": source,
			"/pate.gram":
				"---\ntitle: Pate\nportions: quatre\n---\n\n## Pastry ->&pate\n\nMix @flour{150g}.\n",
		});

		const w = result.warnings.filter(
			(x) => x.code === "INVALID_FRONTMATTER_VALUE",
		);
		expect(w.map((x) => x.data)).toEqual([
			{ key: "portions", specifier: "./pate.gram" },
		]);
		expect(w[0]?.message).toContain('of module "./pate.gram"');
		expect(w[0]?.loc?.uri).toBe("/recipe.gram");
		expect(source.slice(w[0]?.loc?.start, w[0]?.loc?.end)).toStartWith(
			'@use "./pate.gram"',
		);
	});

	it("reports the unread parts of a module's frontmatter on its @use line, once per kind", async () => {
		const source = `@use "./pate.gram" as &pate

## Montage

Use &pate{200g}.
`;
		const { result } = await build({
			"/recipe.gram": source,
			"/pate.gram":
				"---\ntitle: Pate\n# a\nportions: 4\n# b\npublication.x: y\n---\n\n## Pastry ->&pate\n\nMix @flour{150g}.\n",
		});

		const w = result.warnings.filter(
			(x) => x.code === "UNREAD_FRONTMATTER_LINE",
		);
		expect(w.map((x) => x.data)).toEqual([
			{ kind: "comment", specifier: "./pate.gram" },
			{ kind: "dotted-key", specifier: "./pate.gram" },
		]);
		expect(w[0]?.message).toContain('of module "./pate.gram"');
		expect(w[0]?.loc?.uri).toBe("/recipe.gram");
		expect(source.slice(w[0]?.loc?.start, w[0]?.loc?.end)).toStartWith(
			'@use "./pate.gram"',
		);
	});

	it("keeps the host's own unread frontmatter lines in the composed recipe", async () => {
		const source = `---
title: Host
# note
---
@use "./pate.gram" as &pate

Use &pate{200g}.
`;
		const { result } = await build({
			"/recipe.gram": source,
			"/pate.gram":
				"---\ntitle: Pate\n---\n\n## Pastry ->&pate\n\nMix @flour{150g}.\n",
		});
		const w = result.warnings.filter(
			(x) => x.code === "UNREAD_FRONTMATTER_LINE",
		);
		expect(w.map((x) => x.data)).toEqual([{ kind: "comment" }]);
		expect(source.slice(w[0]?.loc?.start, w[0]?.loc?.end)).toBe("# note");
	});

	it("keeps the host's own density on conflict, with DENSITY_OVERRIDE_SHADOWED", async () => {
		const { result, composed } = await build({
			"/recipe.gram": `---
densities: ["honey: 1.4"]
---
@use "./glaze.gram" as &glaze

## Assemble

Use &glaze{100g}.
`,
			"/glaze.gram": `---
densities: ["honey: 1.3"]
---
## Glaze ->&glaze

Mix @honey{100g}.
`,
		});

		const w = result.warnings.find(
			(x) => x.code === "DENSITY_OVERRIDE_SHADOWED",
		);
		expect(w).toBeDefined();
		expect(w?.message).toBe(
			'Density for "honey" in host recipe (1.4) overrides module "./glaze.gram" (1.3).',
		);
		// The host's value survives the merge into the composed AST's own meta.
		expect(composed.ast.meta?.densities).toContain("honey:1.4");
		expect(composed.ast.meta?.densities).not.toContain("honey:1.3");
	});

	it("drops a module's own baker's-percentage base, with IMPORTED_BAKERS_REFERENCE_DROPPED", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

## Assemble

Mix @*sugar{100g}.

Use &pate{200g}.
`,
			// Without dropping the module's own "*" at the module boundary, this
			// composed document would carry two baker's-percentage bases (host's
			// sugar and the module's flour), and the module's would be dropped
			// with a MULTIPLE_BAKERS_PERCENTAGE warning pointing nowhere in the
			// host -- the warning below explains the drop at the import instead.
			"/pate.gram": "## Pastry ->&paton\n\nMix @*flour{200g}.\n",
		});

		const w = result.warnings.find(
			(x) => x.code === "IMPORTED_BAKERS_REFERENCE_DROPPED",
		);
		expect(w).toBeDefined();
		expect(w?.message).toContain("./pate.gram");
	});

	it("drops baker's percentage from inside an Alternative option, not just a bare Ingredient", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

## Assemble

Mix @*sugar{100g}.

Use &pate{200g}.
`,
			"/pate.gram":
				"## Pastry ->&paton\n\nMix @*flour{200g}|@corn_starch{200g}.\n",
		});

		const w = result.warnings.find(
			(x) => x.code === "IMPORTED_BAKERS_REFERENCE_DROPPED",
		);
		expect(w).toBeDefined();
	});

	it("flags a destructured binding never referenced in the host with UNUSED_IMPORT", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./oeufs.gram" as { &blancs, &jaunes }

## Dessert

Whisk &blancs{100g}.
`,
			"/oeufs.gram": `## Blancs ->&blancs

Separate @egg{100g}.

## Jaunes ->&jaunes

Separate @egg{50g}.
`,
		});

		const w = result.warnings.find((x) => x.code === "UNUSED_IMPORT");
		expect(w).toBeDefined();
		expect(w?.message).toContain("jaunes");
		// The referenced binding must not also be flagged.
		expect(w?.message).not.toContain("blancs");
	});

	it("flags an imported binding that shares its slug with a database ingredient, MODULE_BINDING_SHADOWS_INGREDIENT", async () => {
		// Only checked for stocked imports (compose.ts): a spliced/inline
		// import's binding is an intermediate, not a purchasable ingredient, so
		// there's no shopping-list ambiguity to warn about there.
		const host = createFakeHost({
			"/recipe.gram": `@use "./base.gram" as &beurre

## Assemble

Use &beurre{200g}.
`,
			"/base.gram": "## Base ->&paton\n\nMix @flour{200g}.\n",
		});
		const graph = await loadModuleGraph("/recipe.gram", host);
		const composed = composeRecipe(graph, {
			db: { beurre: { name: "Beurre" } },
			stock: new Set(["/base.gram"]),
		});
		const compiled = compile(composed.ast);
		const analyzed = analyze(compiled, {
			beurre: { name: "Beurre" },
			...composed.syntheticIngredients,
		}).result;
		const result = finalizeComposed(analyzed, composed);

		const w = result.warnings.find(
			(x) => x.code === "MODULE_BINDING_SHADOWS_INGREDIENT",
		);
		expect(w).toBeDefined();
		expect(w?.message).toContain("beurre");
	});

	it("resolves a host relative quantity targeting an imported intermediate without error", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate

## Glaçage

Use &pate{200g}.

@sugar{50% &pate}.
`,
			"/pate.gram": "## Pastry ->&paton\n\nMix @flour{200g}.\n",
		});

		expect(result.warnings.map((w) => w.code)).not.toContain(
			"UNDEFINED_REFERENCE",
		);
		const sugar = result.sections
			.flatMap((s) => s.ingredients)
			.find((i) => i.id === "sugar");
		// 50% of the 200g the host requested of &pate.
		const qty = sugar?.qty;
		const value =
			typeof qty === "number" ? qty : (qty as { value?: number })?.value;
		expect(value).toBe(100);
	});

	it("dedups a diamond dependency shared between a stocked and an inline import", async () => {
		const { result } = await build(
			{
				"/recipe.gram": `@use "./b.gram" as &b
@use "./c.gram" as &c

## Assemble

Use &b{1} and &c{1}.
`,
				// b is spliced inline; c is kept stocked. Both import the same d.
				"/b.gram": '@use "./d.gram" as &d\n\n## B ->&b\n\nUse &d{1}.\n',
				"/c.gram": '@use "./d.gram" as &d\n\n## C ->&c\n\nUse &d{1}.\n',
				"/d.gram": "## D ->&d\n\nMix @flour{100g}.\n",
			},
			"/recipe.gram",
			new Set(["/c.gram"]),
		);

		expect(result.warnings.map((w) => w.code)).not.toContain("SCOPE_CONFLICT");
		// b's own flour (via d, inline) shows up as a shopping-list leaf...
		const flourLines = result.shopping_list.filter(
			(i) => "id" in i && i.id === "flour",
		);
		expect(flourLines).toHaveLength(1);
		// ...while c collapses to one purchasable leaf, its own d never spliced.
		const cLine = result.shopping_list.find((i) => "id" in i && i.id === "c");
		expect(cLine).toBeDefined();
	});
});

describe("composeRecipe: @use-level retro-planning (module-imports RFC, stock/retro-planning redesign)", () => {
	it("anchors the section that produces the bound export, not the module's first section", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate ~{-1d}

## Montage

Use &pate{200g}.
`,
			"/pate.gram": `## Petrissage

Mix @flour{200g} for ~{10min}.

## Repos ->&pate

Rest for ~_{60min}.
`,
		});

		expect(result.sections[0]?.title).toBe("Petrissage");
		expect(result.sections[0]?.retro_planning).toBeFalsy();
		expect(result.sections[1]?.title).toBe("Repos");
		expect(result.sections[1]?.retro_planning?.raw).toBe("-1d");
	});

	it("the host's @use-level clause wins over the module's own, with a warning", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./levain.gram" as &levain ~{-2d}

## Pain

Mix in the &levain{200g}.
`,
			"/levain.gram":
				"---\ntitle: Levain\n---\n\n## Levain ~{-1d} ->&levain\n\nMix @flour{200g}.\n",
		});

		expect(result.warnings.map((w) => w.code)).toContain(
			"RETRO_PLANNING_OVERRIDE_SHADOWED",
		);
		expect(result.sections[0]?.retro_planning?.raw).toBe("-2d");
	});

	it("flags a host clause whose comma could be a thousands separator", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./pate.gram" as &pate ~{-1,000h}

## Montage

Use &pate{200g}.
`,
			"/pate.gram": "## Pate ->&pate\n\nMix @flour{200g}.\n",
		});

		const warnings = result.warnings.filter(
			(w) => w.code === "AMBIGUOUS_NUMBER",
		);
		expect(warnings).toHaveLength(1);
		expect(warnings[0]?.item).toBe("Pate");
		expect(result.sections[0]?.retro_planning?.minutes).toBe(-60);
	});
});

// Issue #26: composition scope-qualifies a module's private intermediates
// (`tofu$marinated$pressed`) to keep two modules from colliding, but that
// internal identity used to leak into every rendered label.
describe("composeRecipe display names", () => {
	const labels = (result: Awaited<ReturnType<typeof build>>["result"]) =>
		Object.values(result.registry.ingredients)
			.filter((e) => e.is_intermediate)
			.map((e) => e.name)
			.sort();

	it("labels intermediates of a deep import chain with the authored name", async () => {
		const { result } = await build(
			{
				"/c.gram": `@use "./b.gram" as &tofu

## Assemble

Add the &tofu{}.
`,
				"/b.gram": `@use "./a.gram" as &marinated

## Grill ->&grilled

Pan-fry the &marinated{}.
`,
				"/a.gram": `## Press

Press the @tofu{200g}. ->&pressed

## Marinate ->&marinated

Slice the &pressed{} and coat it.
`,
			},
			"/c.gram",
		);

		expect(result.registry.ingredients["tofu-marinated-pressed"]?.name).toBe(
			"pressed",
		);
		expect(result.registry.ingredients["tofu-marinated"]?.name).toBe(
			"marinated",
		);
		expect(result.registry.ingredients.tofu?.name).toBe("tofu");
		// identity is untouched: sections still chain on the qualified names
		expect(result.sections[1]?.intermediate_preparation).toBe("tofu$marinated");
	});

	it("keeps two modules that each declare &dough distinct but both labelled dough", async () => {
		const { result } = await build({
			"/recipe.gram": `@use "./x.gram" as &x
@use "./y.gram" as &y

## Assemble

Combine &x{} and &y{}.
`,
			"/x.gram": "## X ->&xout\n\nMix @flour{100g} ->&dough.\n",
			"/y.gram": "## Y ->&yout\n\nMix @flour{100g} ->&dough.\n",
		});

		expect(result.registry.ingredients["x-dough"]?.name).toBe("dough");
		expect(result.registry.ingredients["y-dough"]?.name).toBe("dough");
		expect(labels(result)).toEqual(["dough", "dough", "x", "y"]);
	});
});
