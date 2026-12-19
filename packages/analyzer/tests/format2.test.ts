import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAST } from "@gram-lang/parser";
import { compile, type CompilationResult } from "@gram-lang/kitchen";
import {
	type ShoppingEntry2,
	toCompiled2,
	type UnaggregatedRef2,
	type WarningAnchor2,
	warningAnchors2,
} from "@gram-lang/kitchen/format2";
import { parse } from "yaml";
import {
	analyze,
	type AnalyzedCompilationResult,
	type IngredientData,
} from "../src/index";
import { toAnalyzed2 } from "../src/format2";

type Database = Record<string, IngredientData>;

// The analyzed goldens of the conformance suite are the format 1 JSON of the
// reference pipeline, each with the database it ran with: projecting them
// covers every case without analyzing again.
const CASES = join(import.meta.dir, "..", "..", "..", "conformance", "cases");
const cases = readdirSync(CASES).filter((name) =>
	existsSync(join(CASES, name, "analyzed.json")),
);

function read<T>(name: string, file: string): T {
	return JSON.parse(readFileSync(join(CASES, name, file), "utf8"));
}

function databaseOf(name: string): Database {
	return existsSync(join(CASES, name, "database.json"))
		? read(name, "database.json")
		: {};
}

function analyzed2(name: string) {
	return toAnalyzed2(
		read<AnalyzedCompilationResult>(name, "analyzed.json"),
		databaseOf(name),
	);
}

// Every object of the document, with the path that leads to it.
function* objects(
	value: unknown,
	path = "$",
): Generator<[string, Record<string, unknown>]> {
	if (Array.isArray(value)) {
		for (const [i, v] of value.entries()) yield* objects(v, `${path}[${i}]`);
	} else if (typeof value === "object" && value !== null) {
		yield [path, value as Record<string, unknown>];
		for (const [k, v] of Object.entries(value))
			yield* objects(v, `${path}.${k}`);
	}
}

// Format 1 keys of the analyzer that must never reach format 2.
const V1_ONLY = new Set([
	"normalizedMass",
	"conversionMethod",
	"isEstimate",
	"purchasingMass",
	"bakersPercentage",
	"metrics",
	"totalMass",
	"massStatus",
	"missingMassIngredients",
	"sat_fat",
	"mono_fat",
	"poly_fat",
]);

const METHODS = new Set([
	"physical",
	"density",
	"unitWeight",
	"default",
	"explicit",
	"mixed",
]);

// The analyzer's warnings about an ingredient's data (RFC 7.6.10).
const NUTRITION_CODES = new Set([
	"MISSING_INGREDIENT",
	"MISSING_MACROS",
	"UNKNOWN_MASS",
]);

describe("format 2 analyzed projection: invariants on every conformance case", () => {
	it("finds the cases", () => {
		expect(cases.length).toBeGreaterThan(100);
	});

	for (const name of cases) {
		it(name, () => {
			const v1 = read<AnalyzedCompilationResult>(name, "analyzed.json");
			const database = databaseOf(name);
			const doc = toAnalyzed2(v1, database);
			expect(doc.format).toBe(2);
			expect(doc.stage).toBe("analyzed");
			// Deterministic, key order included, and pure: a second projection
			// of a fresh copy writes the same JSON, the inputs are left as read.
			expect(JSON.stringify(analyzed2(name))).toBe(JSON.stringify(doc));
			expect(v1).toEqual(read(name, "analyzed.json"));
			expect(database).toEqual(databaseOf(name));
			expect(doc.generator).toMatch(/^@gram-lang\/analyzer@\d/);
			const problems: string[] = [];
			const ingredients = doc.registry.ingredients;
			for (const [path, obj] of objects(doc)) {
				for (const [key, v] of Object.entries(obj)) {
					if (v === null) problems.push(`${path}.${key} is null`);
					if (v === false) problems.push(`${path}.${key} is false`);
					if (V1_ONLY.has(key) && !path.endsWith(".custom"))
						problems.push(`${path}.${key} is a format 1 key`);
				}
				const mass = obj.mass as Record<string, unknown> | undefined;
				if (mass && "method" in mass && !METHODS.has(mass.method as string))
					problems.push(`${path}.mass.method ${mass.method} unknown`);
				for (const id of (obj.missing as string[] | undefined) ?? [])
					if (!(id in ingredients))
						problems.push(`${path}: missing ${id} not in the registry`);
				// Two shapes of mass only (RFC 7.6.4): a mention's, with a
				// method; a sum's, with neither method nor status.
				if (mass && "status" in mass)
					problems.push(`${path}.mass has a status`);
				if (mass && Array.isArray(mass.missing) && mass.missing.length === 0)
					problems.push(`${path}.mass.missing is empty`);
				if (mass && !("g" in mass) && !mass.missing)
					problems.push(`${path}.mass has neither g nor missing`);
			}
			for (const w of doc.warnings ?? [])
				if (NUTRITION_CODES.has(w.code) && !(w.ref && w.ref in ingredients))
					problems.push(`${w.code} without a registry ref: ${w.message}`);
			for (const [id, def] of Object.entries(ingredients))
				if (def.canonical !== undefined && !(def.canonical in database))
					problems.push(`registry ${id}: canonical ${def.canonical} unknown`);
			// Each weighed mention of a step keeps its mass, none is invented.
			const weighed = (
				steps: unknown,
				test: (o: Record<string, unknown>) => boolean,
			) => [...objects(steps)].filter(([, o]) => test(o)).length;
			expect(
				weighed(
					doc.sections.map((s) => s.steps),
					(o) =>
						typeof o.mass === "object" && o.mass !== null && "method" in o.mass,
				),
			).toBe(
				weighed(
					v1.sections.map((s) => s.steps),
					(o) => "normalizedMass" in o && "conversionMethod" in o,
				),
			);
			expect(problems).toEqual([]);
		});
	}
});

// Paths of `Compiled2` that are missing or changed in `Analyzed2` (a ⊂ b).
function notAdditive(a: unknown, b: unknown, path = "$", out: string[] = []) {
	if (typeof a !== "object" || a === null) {
		if (a !== b) out.push(path);
		return out;
	}
	if (
		typeof b !== "object" ||
		b === null ||
		Array.isArray(a) !== Array.isArray(b)
	) {
		out.push(path);
		return out;
	}
	// The analyzer appends its warnings after kitchen's.
	if (
		Array.isArray(a) &&
		a.length !== (b as unknown[]).length &&
		!(path === "$.warnings" && (b as unknown[]).length > a.length)
	)
		out.push(`${path}.length`);
	for (const [key, value] of Object.entries(a)) {
		// Declared exceptions (RFC 4.6): the analyzed shopping list resolves
		// formulas and merges entries; it loses no usage id (checked below).
		if (
			path === "$" &&
			(key === "stage" || key === "generator" || key === "shoppingList")
		)
			continue;
		if (!(key in b)) out.push(`${path}.${key}`);
		else
			notAdditive(
				value,
				(b as Record<string, unknown>)[key],
				`${path}.${key}`,
				out,
			);
	}
	return out;
}

/** Timers kitchen could not time and the analyzer did (a formula resolved). */
function timersResolved(compiled: unknown, analyzed: unknown): number {
	const timed = (doc: unknown) =>
		[...objects(doc)].filter(([, o]) => o.kind === "timer" && "seconds" in o)
			.length;
	return timed(analyzed) - timed(compiled);
}

describe("format 2 analyzed projection: Compiled2 ⊂ Analyzed2", () => {
	for (const name of cases)
		it(name, () => {
			const compiled = toCompiled2(
				read<CompilationResult>(name, "compiled.json"),
			);
			const analyzed = analyzed2(name);
			// `tasks` and `schedule` are a declared exception (RFC invariant 4),
			// checked on their own below.
			const { tasks: t1, schedule: s1, ...recipe } = compiled;
			const { tasks: t2, schedule: s2, ...analyzedRecipe } = analyzed;
			expect(notAdditive(recipe, analyzedRecipe)).toEqual([]);
			if (timersResolved(compiled.sections, analyzed.sections) === 0) {
				expect(t2).toEqual(t1);
				expect(s2).toEqual(s1);
			} else {
				// Planned again (`054`): no task, step nor section id lost.
				const ids = new Set((t2 ?? []).map((t) => t.id));
				expect((t1 ?? []).filter((t) => !ids.has(t.id))).toEqual([]);
			}
		});
});

// The analyzer's own codes (`MISSING_INGREDIENT`, `UNKNOWN_MASS`...) only
// show in an analyzed document: same table as kitchen's (RFC 4.8).
describe("format 2 analyzed projection: the anchors of each warning code", () => {
	const table: Record<string, readonly WarningAnchor2[]> = warningAnchors2;
	for (const name of cases)
		it(name, () => {
			const problems: string[] = [];
			for (const w of analyzed2(name).warnings ?? [])
				for (const anchor of table[w.code] ?? [])
					if (w[anchor] === undefined) problems.push(`${w.code}: no ${anchor}`);
			expect(problems).toEqual([]);
		});
});

// Every usage id of a shopping list, with the registry ids it points to.
function shoppingIds(list: ShoppingEntry2[] = []): {
	usageIds: string[];
	refs: string[];
} {
	const usageIds: string[] = [];
	const refs: string[] = [];
	for (const entry of list) {
		const items =
			entry.kind === "alternative"
				? entry.options
				: entry.kind === "composite"
					? [
							...(entry.direct ? [{ ...entry.direct, ref: entry.ref }] : []),
							...entry.children,
						]
					: [entry];
		if (entry.kind === "composite") refs.push(entry.ref);
		for (const item of items) {
			usageIds.push(...item.usageIds);
			refs.push(item.ref);
		}
	}
	return { usageIds, refs };
}

describe("format 2 analyzed projection: shopping list", () => {
	for (const name of cases)
		it(name, () => {
			const compiled = toCompiled2(
				read<CompilationResult>(name, "compiled.json"),
			);
			const doc = analyzed2(name);
			const before = shoppingIds(compiled.shoppingList);
			const after = shoppingIds(doc.shoppingList);
			// No compiled usage id is lost, none appears twice.
			expect([...after.usageIds].sort()).toEqual([...before.usageIds].sort());
			for (const ref of after.refs)
				expect(doc.registry.ingredients).toHaveProperty([ref]);
			// An unaggregated mention belongs to its own line.
			for (const [, obj] of objects(doc.shoppingList))
				for (const u of (obj.unaggregated as UnaggregatedRef2[]) ?? [])
					expect((obj.usageIds as string[]).includes(u.usageId)).toBe(true);
		});
});

describe("format 2 analyzed projection: merged lines", () => {
	const project = (src: string, database: Database = {}) =>
		toAnalyzed2(analyze(compile(getAST(src)), database).result, database);

	it("a line merged across names points to its first mention", () => {
		const name = "db-010-alias-plural-merge";
		const doc = project(
			readFileSync(join(CASES, name, "input.gram"), "utf8"),
			databaseOf(name),
		);
		expect(doc.shoppingList).toEqual([
			{
				kind: "item",
				ref: "oeuf",
				usageIds: ["1", "2"],
				amount: { kind: "single", value: 150, unit: "g" },
				mass: { g: 150, estimate: true },
			},
		]);
		expect(doc.registry.ingredients.oeuf?.canonical).toBe("eggs");
	});

	it("a formula the analyzer resolves is no longer unaggregated", () => {
		const doc = project("Mix @flour{250 g} and @water{60% @&flour}.");
		const water = doc.shoppingList?.find(
			(e) => e.kind === "item" && e.ref === "water",
		);
		expect(water).toMatchObject({
			amount: { kind: "single", value: 150, unit: "g" },
		});
		expect(water).not.toHaveProperty("unaggregated");
	});
});

describe("format 2 analyzed projection: mention masses", () => {
	const project = (src: string) =>
		toAnalyzed2(analyze(compile(getAST(src)), {}).result, {});
	const tokens = (src: string) =>
		project(src).sections.flatMap((s) =>
			s.steps.flatMap((st) =>
				st.kind === "step"
					? st.content.filter((c) => typeof c !== "string")
					: [],
			),
		);

	// Format 2 inserts the blank between two elements as a string of its own:
	// the tokens no longer sit at the index of their format 1 mention.
	it("two elements in a row each get their own mass and baker's percentage", () => {
		expect(
			tokens("Mix @*flour{500 g} @water{350 g} ~{1 min}, then @salt{10 g}.\n"),
		).toMatchObject([
			{ ref: "flour", mass: { g: 500 }, bakers: 100 },
			{ ref: "water", mass: { g: 350 }, bakers: 70 },
			{ kind: "timer" },
			{ ref: "salt", mass: { g: 10 }, bakers: 2 },
		]);
	});
});

describe("format 2 analyzed projection: a sum weighed in several ways", () => {
	const database: Database = {
		sugar: { name: "sugar", physical: { density: 0.85, yield: 1 } },
	};
	const massOf = (src: string) =>
		toAnalyzed2(analyze(compile(getAST(src)), database).result, database)
			.sections.flatMap((s) =>
				s.steps.flatMap((st) => (st.kind === "step" ? st.content : [])),
			)
			.flatMap((c) => (typeof c !== "string" && "mass" in c ? [c.mass] : []));

	// Format 1 says `estimate`: only a sum of several methods gets it.
	it("a volume by density plus grams is mixed, and an estimate", () => {
		expect(massOf("Mix @sugar{1 cup + 20 g}.\n")).toEqual([
			{ g: 221.1, method: "mixed", estimate: true },
		]);
	});

	// Format 1 says `explicit`, as for a volume alone: the terms tell them apart.
	it("a volume by the recipe's density plus grams is mixed, not an estimate", () => {
		expect(
			massOf(
				"---\ndensities: [sugar:0.85]\n---\n\nMix @sugar{1 cup + 20 g}.\n",
			),
		).toEqual([{ g: 221.1, method: "mixed" }]);
		expect(
			massOf("---\ndensities: [sugar:0.85]\n---\n\nMix @sugar{1 cup}.\n"),
		).toEqual([{ g: 201.1, method: "explicit" }]);
	});

	it("a sum weighed one way keeps that way", () => {
		expect(massOf("Mix @sugar{1 cup + 1 tbsp}.\n")).toEqual([
			{ g: 213.67, method: "density", estimate: true },
		]);
		expect(massOf("Mix @sugar{1 kg + 20 g}.\n")).toEqual([
			{ g: 1020, method: "physical" },
		]);
	});
});

describe("format 2 analyzed projection: nutrition per portion", () => {
	const name = "db-002-nutrition-full-macros";
	const database = databaseOf(name);
	const source = readFileSync(join(CASES, name, "input.gram"), "utf8");
	const withPortions = (portions: string) =>
		source.replace("---\n", `---\nportions: ${portions}\n`);
	const run = (src: string, options?: { portions: number }) =>
		analyze(compile(getAST(src)), database, options).result;

	it("a range has one profile per bound, each from the unrounded sums", () => {
		const nutrition = toAnalyzed2(run(withPortions("2-4")), database).analysis
			.nutrition;
		expect(nutrition?.portions).toEqual({ kind: "range", min: 2, max: 4 });
		const at = (count: number) =>
			toAnalyzed2(run(withPortions(String(count))), database).analysis.nutrition
				?.perPortion;
		const single = (count: number) => {
			const p = at(count);
			return p?.kind === "single" ? p.macros : undefined;
		};
		expect(nutrition?.perPortion).toEqual({
			kind: "range",
			smallest: single(4),
			largest: single(2),
		});
	});

	it("the caller's portions win over a range in the frontmatter", () => {
		const nutrition = toAnalyzed2(
			run(withPortions("2-4"), { portions: 3 }),
			database,
		).analysis.nutrition;
		expect(nutrition?.portions).toEqual({ kind: "single", value: 3 });
		expect(nutrition?.perPortion?.kind).toBe("single");
	});

	it("one portion is the total: no perPortion", () => {
		const nutrition = toAnalyzed2(run(withPortions("1")), database).analysis
			.nutrition;
		expect(nutrition?.portions).toEqual({ kind: "single", value: 1 });
		expect(nutrition?.perPortion).toBeUndefined();
	});
});

describe("format 2 analyzed projection: nutrition basis", () => {
	const database: Database = {
		flour: {
			name: "flour",
			nutrition: { calories: 364, carbs: 76, protein: 10, fat: 1 },
		},
		water: { name: "water" },
	};
	const analysisOf = (body: string) =>
		toAnalyzed2(analyze(compile(getAST(body)), database).result, database)
			.analysis;

	it("a basis equal to the recipe's mass is omitted", () => {
		const analysis = analysisOf("Mix @flour{500 g}.\n");
		expect(analysis.mass).toEqual({ g: 500 });
		expect(analysis.nutrition?.basis).toBeUndefined();
	});

	// The rule `missing` present iff the sum is incomplete holds on the basis too.
	it("lists the ingredients left out for no nutrition data or no database entry", () => {
		const analysis = analysisOf(
			"Mix @flour{500 g}, @water{300 g} and @butter{50 g}.\n",
		);
		expect(analysis.mass).toEqual({ g: 850 });
		expect(analysis.nutrition?.basis).toEqual({
			g: 500,
			missing: ["water", "butter"],
		});
	});

	it("a mass missing from both sums leaves the basis equal, so omitted", () => {
		const analysis = analysisOf("Mix @flour{500 g} and @eggs{2}.\n");
		expect(analysis.mass).toEqual({ g: 500, missing: ["eggs"] });
		expect(analysis.nutrition?.basis).toBeUndefined();
	});

	// by design: an ingredient without a quantity is a trace for nutrition
	// (`calculateNutrition`), an unknown mass for the recipe's total.
	it("an ingredient without a quantity is missing from the mass, not the basis", () => {
		const analysis = analysisOf("Mix @flour{500 g} and @salt{}.\n");
		expect(analysis.mass).toEqual({ g: 500, missing: ["salt"] });
		expect(analysis.nutrition?.basis).toEqual({ g: 500 });
	});

	it("a basis with nothing counted has no grams, only missing", () => {
		const analysis = analysisOf("Pour @water{300 g}.\n");
		expect(analysis.mass).toEqual({ g: 300 });
		expect(analysis.nutrition?.basis).toEqual({ missing: ["water"] });
	});
});

// The playground's Neapolitan pizza and the database it runs with.
function pizza(): { src: string; database: Database } {
	const docs = join(import.meta.dir, "..", "..", "docs");
	return {
		src: readFileSync(join(docs, "public", "examples", "pizza.gram"), "utf8"),
		database: parse(
			readFileSync(
				join(docs, "src", "components", "playground", "ingredients.yaml"),
				"utf8",
			),
		),
	};
}

describe("format 2 size: an indicator, not a target (RFC 1, 3.5)", () => {
	// Minified JSON of the pizza, in bytes, measured on 2026-12-19. A growth
	// past 10 % fails, to be looked at: when it is wanted (a field the
	// contract needs), measure again and raise the reference here, with the
	// date. Size alone never justifies dropping a field.
	const REFERENCE = { compiled: 8420, analyzed: 9868 };
	const bytes = (doc: unknown) =>
		new TextEncoder().encode(JSON.stringify(doc)).length;

	it("the pizza grows less than 10 % past its reference", () => {
		const { src, database } = pizza();
		const compiled = compile(getAST(src));
		const size = {
			compiled: bytes(toCompiled2(compiled)),
			analyzed: bytes(
				toAnalyzed2(analyze(compiled, database).result, database),
			),
		};
		expect(size.compiled).toBeLessThanOrEqual(REFERENCE.compiled * 1.1);
		expect(size.analyzed).toBeLessThanOrEqual(REFERENCE.analyzed * 1.1);
	});
});

describe("format 2 analyzed projection: three cases in full", () => {
	it("Neapolitan pizza (playground database)", () => {
		const { src, database } = pizza();
		const { result } = analyze(compile(getAST(src)), database);
		const { generator, ...doc } = toAnalyzed2(result, database);
		expect(generator).toMatch(/^@gram-lang\/analyzer@/);
		expect(doc).toMatchSnapshot();
	});
	for (const name of ["051-ratio-with-unit", "044-quantity-compound"])
		it(name, () => {
			const { generator: _, ...doc } = analyzed2(name);
			expect(doc).toMatchSnapshot();
		});
});
