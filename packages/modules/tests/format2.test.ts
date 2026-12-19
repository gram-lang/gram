import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { getAST } from "@gram-lang/parser";
import { toAnalyzed2 } from "@gram-lang/analyzer/format2";
import {
	toCompiled2,
	type WarningAnchor2,
	warningAnchors2,
} from "@gram-lang/kitchen/format2";
import {
	compileComposedGraph2,
	moduleWarningAnchors2,
	toComposedAnalyzed2,
	toComposedCompiled2,
} from "../src/format2";
import type { ModuleHost } from "../src/host";
import { loadModuleGraph } from "../src/graph";
import { compileComposedGraph } from "../src/pipeline";
import { createFakeHost } from "./fake-host";

async function composed(
	files: Record<string, string>,
	stock?: Set<string>,
	entry = "/recipe.gram",
	host: ModuleHost = createFakeHost(files),
) {
	const graph = await loadModuleGraph(entry, host);
	const run = compileComposedGraph(graph, { analyzer: {}, stock });
	const db = { ...run.composed.syntheticIngredients };
	return {
		run,
		compiled: toComposedCompiled2(run.compiled, run.composed),
		analyzed: toComposedAnalyzed2(run.analyzed!.result, db, run.composed),
	};
}

const D = "## D ->&d\n\nMix @flour{100 g}.\n";

describe("format 2 composed projection", () => {
	it("a recipe without @use comes out as kitchen's and the analyzer's", async () => {
		const { run, compiled, analyzed } = await composed({
			"/recipe.gram": "## A\n\nMix @flour{100 g} and @water{60 g}.\n",
		});
		expect(JSON.stringify(compiled)).toBe(
			JSON.stringify(toCompiled2(run.compiled)),
		);
		expect(JSON.stringify(analyzed)).toBe(
			JSON.stringify(toAnalyzed2(run.analyzed!.result, {})),
		);
		expect(compiled).not.toHaveProperty("modules");
	});

	it("a diamond inserts the same file twice: two entries, each under its importer", async () => {
		const { compiled } = await composed({
			"/recipe.gram":
				'@use "./b.gram" as &b\n@use "./c.gram" as &c\n\n## Assemble\n\nMix &b{} and &c{}.\n',
			"/b.gram": '@use "./d.gram" as &d\n\n## B ->&b\n\nAdd &d{}.\n',
			"/c.gram": '@use "./d.gram" as &d\n\n## C ->&c\n\nAdd &d{}.\n',
			"/d.gram": D,
		});
		expect(compiled.modules?.map((m) => [m.id, m.uri, m.importedBy])).toEqual([
			["m0", "/b.gram", undefined],
			["m1", "/d.gram", "m0"],
			["m2", "/c.gram", undefined],
			["m3", "/d.gram", "m2"],
		]);
		expect(compiled.sections.map((s) => [s.title, s.module])).toEqual([
			["D", "m1"],
			["B", "m0"],
			["D", "m3"],
			["C", "m2"],
			["Assemble", undefined],
		]);
	});

	it("a module imported twice inserts its own imports twice", async () => {
		const { compiled } = await composed({
			"/recipe.gram":
				'@use "./b.gram" as &b1\n@use "./b.gram" as &b2\n\n## Assemble\n\nMix &b1{} and &b2{}.\n',
			"/b.gram": '@use "./d.gram" as &d\n\n## B ->&b\n\nAdd &d{}.\n',
			"/d.gram": D,
		});
		expect(
			compiled.modules?.map((m) => [m.id, m.bindings, m.importedBy]),
		).toEqual([
			["m0", ["b1"], undefined],
			["m1", ["d"], "m0"],
			["m2", ["b2"], undefined],
			["m3", ["d"], "m2"],
		]);
		expect(compiled.sections.map((s) => s.module)).toEqual([
			"m1",
			"m0",
			"m3",
			"m2",
			undefined,
		]);
	});

	it("a destructured import is one entry with every binding", async () => {
		const { compiled } = await composed({
			"/recipe.gram":
				'@use "./oeufs.gram" as { &blancs, &jaunes }\n\n## Dessert\n\nMix &blancs{} and &jaunes{}.\n',
			"/oeufs.gram":
				"## Blancs ->&blancs\n\nWhisk @egg whites{2}.\n\n## Jaunes ->&jaunes\n\nBeat @egg yolks{2}.\n",
		});
		expect(compiled.modules).toEqual([
			{
				id: "m0",
				uri: "/oeufs.gram",
				bindings: ["blancs", "jaunes"],
				meta: {},
				mode: "inline",
			},
		]);
		expect(compiled.sections.map((s) => s.module)).toEqual([
			"m0",
			"m0",
			undefined,
		]);
	});

	it("the factor is the product along the chain, root first, as applied", async () => {
		const { run, compiled } = await composed({
			"/recipe.gram": '@use "./b.gram" as &b\n\n## A\n\nMix &b{800 g}.\n',
			"/b.gram": '@use "./d.gram" as &d\n\n## B ->&b\n\nAdd &d{200 g}.\n',
			"/d.gram": D,
		});
		// Format 1 gives each import's own factor, at its site.
		const local = (uri: string) =>
			run.compiled.modules?.find((m) => m.uri === uri)?.scaleFactor ?? NaN;
		const [b, d] = compiled.modules ?? [];
		expect(b?.uri).toBe("/b.gram");
		expect(d?.scaleFactor).toBe(local("/b.gram") * local("/d.gram"));
		expect(d?.scaleFactor).not.toBe(local("/d.gram"));
		const flour = compiled.sections[0]?.steps
			.flatMap((s) => (s.kind === "step" ? s.content : []))
			.find((c) => typeof c !== "string" && c.kind === "ingredient");
		expect(flour).toMatchObject({
			amount: { kind: "single", value: 100 * (d?.scaleFactor ?? 0) },
		});
	});

	it("a stocked import is an entry no section points to", async () => {
		const { analyzed } = await composed(
			{
				"/recipe.gram":
					'@use "./pate.gram" as &pate\n\n## Montage\n\nFoncer avec &pate{250 g}.\n',
				"/pate.gram":
					"---\ntitle: Pate\n---\n\n## Pate ->&pate\n\nMix @flour{500 g}.\n",
			},
			new Set(["/pate.gram"]),
		);
		expect(analyzed.modules).toEqual([
			{
				id: "m0",
				uri: "/pate.gram",
				bindings: ["pate"],
				meta: { title: "Pate" },
				scaleFactor: 0.5,
				mode: "stocked",
			},
		]);
		expect(analyzed.sections.map((s) => s.module)).toEqual([undefined]);
	});

	it("a refused share or ratio in a module keeps the target its author wrote", async () => {
		const { run, compiled } = await composed({
			"/recipe.gram": '@use "./b.gram" as &b\n\n## A\n\nMix &b{}.\n',
			"/b.gram":
				'@use "./d.gram" as &pate\n\n## B ->&b\n\nAdd &pate{}, @salt{1/0% &pate} and @sugar{1/0 / 100 g @&pate}.\n',
			"/d.gram": D,
		});
		// Composition renames the target (`b-pate`): never shown.
		expect(Object.keys(run.compiled.registry.ingredients)).toContain("b-pate");
		const amounts = compiled.sections
			.flatMap((s) => s.steps ?? [])
			.flatMap((st) => (st.kind === "step" ? st.content : []))
			.flatMap((t) =>
				typeof t !== "string" && t.kind === "ingredient" && !t.reference
					? [[t.ref, t.amount]]
					: [],
			)
			.filter(([ref]) => ref === "salt" || ref === "sugar");
		expect(amounts).toEqual([
			["salt", { kind: "text", text: "1/0% &pate" }],
			["sugar", { kind: "text", text: "1/0 / 100 g @&pate" }],
		]);
	});

	it("a warning on a private intermediate of a module points at its registry id", async () => {
		// `mod-009`: format 1 names the intermediate `a$b`, registered as `a-b`.
		const { run, compiled } = await composed({
			"/recipe.gram": '@use "./a.gram" as &a\n\n## Section\n\nUse &a{1}.\n',
			"/a.gram": '@use "./b.gram" as &b\n\n## A ->&a\n\nUse &b{1}.\n',
			"/b.gram": '@use "./a.gram" as &a\n\n## B ->&b\n\nUse &a{1}.\n',
		});
		expect(
			run.compiled.warnings
				.filter((w) => w.code === "CIRCULAR_REFERENCE")
				.map((w) => w.item),
		).toEqual(["a", "a$b"]);
		expect(
			compiled.warnings
				?.filter((w) => w.code === "CIRCULAR_REFERENCE")
				.map((w) => [w.ref, w.refKind]),
		).toEqual([
			["a", "ingredient"],
			["a-b", "ingredient"],
		]);
	});

	it("by design: DENSITY_OVERRIDE_SHADOWED has no ref until 2.0", async () => {
		// The code predates 1.3.0, so format 1 gets no field naming the
		// ingredient, and rebuilding it would mean replaying the recursive
		// merge of `densities:` (RFC 8).
		const { compiled } = await composed({
			"/recipe.gram":
				'---\ndensities: ["honey: 1.4"]\n---\n\n@use "./glaze.gram" as &glaze\n\n## Assemble\n\nUse &glaze{100g}.\n',
			"/glaze.gram":
				'---\ndensities: ["honey: 1.3"]\n---\n\n## Glaze ->&glaze\n\nMix @honey{100g}.\n',
		});
		const w = compiled.warnings?.find(
			(w) => w.code === "DENSITY_OVERRIDE_SHADOWED",
		);
		expect(compiled.registry.ingredients).toHaveProperty("honey");
		expect(w?.loc).toBeDefined();
		expect(w).not.toHaveProperty("ref");
	});

	it("modules sits after meta, module before a section's mass", async () => {
		const { analyzed } = await composed({
			"/recipe.gram": '@use "./d.gram" as &d\n\n## A\n\nMix &d{}.\n',
			"/d.gram": D,
		});
		const keys = Object.keys(analyzed);
		expect(keys.indexOf("modules")).toBe(keys.indexOf("meta") + 1);
		expect(Object.keys(analyzed.sections[0] ?? {})).toEqual([
			"id",
			"title",
			"produces",
			"module",
			"mass",
			"steps",
		]);
	});
});

// Every module case of the conformance suite, run in memory: the insertions
// are not in the format 1 goldens.
const CASES = join(import.meta.dir, "..", "..", "..", "conformance", "cases");
const modCases = readdirSync(CASES).filter((name) => name.startsWith("mod-"));

function caseHost(dir: string): ModuleHost {
	return {
		resolve: (specifier, fromUri) =>
			posix.normalize(
				specifier.startsWith("@/")
					? specifier.slice(2)
					: posix.join(posix.dirname(fromUri), specifier),
			),
		read: (uri) => readFileSync(join(dir, uri), "utf8"),
	};
}

// Exact text (RFC 4.1, 7.6.1), as `@gram-lang/kitchen` checks it on the
// other cases: a step of the recipe's own sections, its elements left out, is
// its source, its elements left out. Spliced sections come from the modules'
// files, not the entry's.
const ELEMENT = "\u0000";

function sourceSteps(source: string): string[] {
	const steps: string[] = [];
	const visit = (node: unknown): void => {
		if (Array.isArray(node)) {
			for (const child of node) visit(child);
			return;
		}
		if (typeof node !== "object" || node === null) return;
		const n = node as Record<string, unknown>;
		if (n.type === "Step" && Array.isArray(n.children)) {
			const children = n.children as {
				type: string;
				value?: string;
				loc?: { start: number; end: number };
			}[];
			let text = "";
			for (const [i, child] of children.entries()) {
				if (child.type === "Text") {
					text += child.value ?? "";
					continue;
				}
				text += ELEMENT;
				const next = children[i + 1];
				if (child.loc && next?.loc)
					text += source
						.slice(child.loc.end, next.loc.start)
						.replace(/\s*\n\s*/g, " ");
			}
			steps.push(text);
		}
		for (const child of Object.values(n)) visit(child);
	};
	visit(getAST(source));
	return steps;
}

describe("format 2 composed projection: invariants on every module case", () => {
	it("finds the cases", () => {
		expect(modCases.length).toBeGreaterThan(30);
	});

	for (const name of modCases)
		it(name, async () => {
			const dir = join(CASES, name);
			let stock: Set<string> | undefined;
			try {
				const options = JSON.parse(
					readFileSync(join(dir, "options.json"), "utf8"),
				);
				const specs: string[] | undefined = options.composeOptions?.stock;
				if (specs)
					stock = new Set(
						specs.map((s) => caseHost(dir).resolve(s, "input.gram")),
					);
			} catch {}
			const { analyzed } = await composed(
				{},
				stock,
				"input.gram",
				caseHost(dir),
			);
			// Deterministic, key order included: a second run writes the same JSON.
			const again = await composed({}, stock, "input.gram", caseHost(dir));
			expect(JSON.stringify(again.analyzed)).toBe(JSON.stringify(analyzed));
			const unique = (ids: string[]) =>
				expect(new Set(ids).size).toBe(ids.length);
			const modules = analyzed.modules ?? [];
			unique(modules.map((m) => m.id));
			unique(analyzed.sections.map((s) => s.id));
			unique((analyzed.tasks ?? []).map((t) => t.id));
			const seen = new Set<string>();
			for (const m of modules) {
				// Parent first: `importedBy` points back.
				if (m.importedBy !== undefined)
					expect(seen.has(m.importedBy)).toBe(true);
				seen.add(m.id);
				expect(m.bindings.length).toBeGreaterThan(0);
			}
			const ids = new Set(modules.map((m) => m.id));
			for (const s of analyzed.sections)
				if (s.module !== undefined) expect(ids.has(s.module)).toBe(true);
			// A stocked insertion inserts no section.
			const stocked = new Set(
				modules.filter((m) => m.mode === "stocked").map((m) => m.id),
			);
			for (const s of analyzed.sections)
				expect(stocked.has(s.module ?? "")).toBe(false);
			// Every code in one of the two tables, with its anchors (RFC 4.8).
			const table: Record<string, readonly WarningAnchor2[]> = {
				...warningAnchors2,
				...moduleWarningAnchors2,
			};
			const problems: string[] = [];
			for (const w of analyzed.warnings ?? []) {
				const required = table[w.code];
				if (required === undefined) problems.push(`${w.code}: no table`);
				for (const anchor of required ?? [])
					if (w[anchor] === undefined) problems.push(`${w.code}: no ${anchor}`);
			}
			expect(problems).toEqual([]);
			// The recipe's own sections give their source back.
			const own = analyzed.sections
				.filter((s) => s.module === undefined)
				.flatMap((s) =>
					s.steps.flatMap((item) =>
						item.kind === "step"
							? [
									item.content
										.map((c) => (typeof c === "string" ? c : ELEMENT))
										.join(""),
								]
							: [],
					),
				);
			const source = sourceSteps(readFileSync(join(dir, "input.gram"), "utf8"));
			expect(own.length).toBe(source.length);
			const show = (t?: string) =>
				JSON.stringify(t?.replaceAll(ELEMENT, "|·|"));
			expect(
				own.flatMap((step, i) =>
					step === source[i] || step === source[i]?.trim()
						? []
						: [`${show(source[i])} -> ${show(step)}`],
				),
			).toEqual([]);
		});
});

describe("compileComposedGraph2: the experimental pipeline", () => {
	const files = {
		"/recipe.gram":
			'---\nlanguage: en\n---\n\n@use "./d.gram" as &d\n\n## Bake\n\nAdd &d{} and @water{60 g}.\n',
		"/d.gram": D,
	};
	const db = {
		flour: { density: 0.6, aliases: ["flour"] },
		water: { density: 1, aliases: ["water"] },
	};

	it("is compileComposedGraph() then the projections, modules kept", async () => {
		const graph = await loadModuleGraph("/recipe.gram", createFakeHost(files));
		const options = { db, analyzer: {}, compile: { scaleFactor: 2 } };
		const v1 = compileComposedGraph(graph, options);
		const v2 = compileComposedGraph2(graph, options);
		expect(v2.compiled).toEqual(toComposedCompiled2(v1.compiled, v1.composed));
		expect(v2.analyzed).toEqual(
			toComposedAnalyzed2(v1.analyzed!.result, db, v1.composed, {
				lang: "en",
			}),
		);
		expect(v2.compiled.modules?.map((m) => m.uri)).toEqual(["/d.gram"]);
		expect(v2.recipeLanguage).toBe("en");
		expect(v2.usedStock).toEqual(v1.usedStock);
	});

	it("gives no analysis when none is asked for", async () => {
		const graph = await loadModuleGraph("/recipe.gram", createFakeHost(files));
		expect(compileComposedGraph2(graph, { db }).analyzed).toBeNull();
	});

	it("weighs a stocked import with its synthetic entry", async () => {
		const graph = await loadModuleGraph("/recipe.gram", createFakeHost(files));
		const stock = new Set(["/d.gram"]);
		const v1 = compileComposedGraph(graph, { db, analyzer: {}, stock });
		const v2 = compileComposedGraph2(graph, { db, analyzer: {}, stock });
		expect(v2.usedStock).toEqual(stock);
		expect(v2.analyzed).toEqual(
			toComposedAnalyzed2(
				v1.analyzed!.result,
				{ ...v1.composed.syntheticIngredients, ...db },
				v1.composed,
				{ lang: "en" },
			),
		);
	});
});
