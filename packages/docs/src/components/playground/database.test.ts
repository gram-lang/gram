import { describe, expect, test } from "bun:test";
import { analyze } from "@gram-lang/analyzer";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import { parseDatabaseYaml } from "./database";

describe("playground editable ingredients.yaml", () => {
	test("parses valid YAML and feeds density and nutrition into analyze()", async () => {
		const yaml = `
salt:
  name: Salt
  physical:
    density: 2.0
  nutrition:
    calories: 0
    sodium: 38758
`;
		const parsed = await parseDatabaseYaml(yaml, "Expected mapping");
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		const recipe = `## Test\n\n[Season] Add @salt{10 ml}.\n`;
		const compiled = compile(getAST(recipe));
		const analyzed = analyze(compiled, parsed.database, {
			standardize: true,
			nutrition: true,
			lang: "en",
		});

		const salt = analyzed.result.shopping_list.find((i) => i.id === "salt");
		expect(salt?.normalizedMass).toBe(20);
	});

	test("supports custom ingredients in another language", async () => {
		const yaml = `
mehl:
  name: Mehl
  physical:
    density: 0.55
  nutrition:
    calories: 360
`;
		const parsed = await parseDatabaseYaml(yaml, "Expected mapping");
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;

		const recipe = `## Brot\n\n[Mix] @Mehl{100 ml}.\n`;
		const compiled = compile(getAST(recipe));
		const analyzed = analyze(compiled, parsed.database, {
			standardize: true,
			nutrition: true,
			lang: "en",
		});

		const mehl = analyzed.result.shopping_list.find((i) => i.id === "mehl");
		expect(mehl?.normalizedMass).toBe(55);
	});

	test("treats empty YAML as an empty database", async () => {
		const parsed = await parseDatabaseYaml(
			"   \n# comment only\n",
			"Expected mapping",
		);
		expect(parsed).toEqual({ ok: true, database: {} });
	});

	test("rejects non-mapping root values with the provided message", async () => {
		const parsed = await parseDatabaseYaml(
			"- flour\n- salt\n",
			"Expected mapping",
		);
		expect(parsed).toEqual({ ok: false, error: "Expected mapping" });
	});

	test("skips null or scalar entries mid-keystroke without crashing analyze()", async () => {
		const yaml = `
salt:
  name: Salt
  physical:
    density: 1.2
half_typed:
bad_entry: "oops"
`;
		const parsed = await parseDatabaseYaml(yaml, "Expected mapping");
		expect(parsed.ok).toBe(true);
		if (!parsed.ok) return;
		expect(Object.keys(parsed.database)).toEqual(["salt"]);

		const recipe = `## Test\n\n[Season] Add @salt{10 ml}.\n`;
		const analyzed = analyze(compile(getAST(recipe)), parsed.database, {
			standardize: true,
			nutrition: true,
			lang: "en",
		});
		expect(
			analyzed.result.shopping_list.find((i) => i.id === "salt")
				?.normalizedMass,
		).toBe(12);
	});

	test("reports syntax errors with an offset without throwing", async () => {
		const parsed = await parseDatabaseYaml(
			"salt:\n  name: [unclosed\n",
			"Expected mapping",
		);
		expect(parsed.ok).toBe(false);
		if (parsed.ok) return;
		expect(parsed.error.length).toBeGreaterThan(0);
		expect(typeof parsed.offset).toBe("number");
	});
});
