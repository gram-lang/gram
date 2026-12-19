import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "../src/index";
import { compile2 } from "../src/format2";
import { applyScale } from "../src/scale";
import { WarningCode } from "../src/warnings";

const source = (...steps: string[]) => `## Prep\n\n${steps.join("\n\n")}\n`;

const quantityWarnings = (text: string) =>
	compile(getAST(text)).warnings.filter(
		(w) => w.code === WarningCode.INVALID_QUANTITY,
	);

// #385: one unusual quantity failed the whole file. Since 1.8.0 its braces
// are kept as written, the compiler warns, and the rest compiles.
describe("INVALID_QUANTITY on unreadable braces (#385)", () => {
	it("keeps an ingredient's text, unscaled, and compiles the rest", () => {
		const text = source(
			"Add @levure{1 sachet de 7,5 g}(fraîche) to @farine{500 g}.",
		);
		const result = compile(getAST(text));
		const [warning] = result.warnings;
		expect(result.warnings).toHaveLength(1);
		expect(warning).toMatchObject({
			code: WarningCode.INVALID_QUANTITY,
			data: { reason: "notAQuantity" },
			message:
				'Quantity "1 sachet de 7,5 g" of "levure" is not read: Gram reads a number and/or a unit in braces (e.g. {200 g} or {1/2 c.à.s}). It is not scaled, nor counted in the nutrition.',
		});
		expect(text.slice(warning!.loc!.start, warning!.loc!.end)).toBe(
			"{1 sachet de 7,5 g}",
		);
		const [levure, farine] = result.sections[0]!.ingredients;
		expect(levure).toMatchObject({
			qty: "1 sachet de 7,5 g",
			preparation: "fraîche",
		});
		expect(farine).toMatchObject({ qty: 500, unit: "g" });
		const scaled = applyScale(result, 2);
		expect(scaled.sections[0]!.ingredients[0]!.qty).toBe("1 sachet de 7,5 g");
		expect(scaled.sections[0]!.ingredients[1]!.qty).toBe(1000);
	});

	it("keeps the text in the shopping list and in format 2", () => {
		const text = source("Add @levure{1 sachet de 7,5 g}.");
		const result = compile(getAST(text));
		expect(result.shopping_list[0]).toMatchObject({
			id: "levure",
			variable_entries: ["1 sachet de 7,5 g"],
		});
		const json = JSON.stringify(compile2(getAST(text)));
		expect(json).toContain('{"kind":"text","text":"1 sachet de 7,5 g"}');
	});

	it("keeps a reference's text", () => {
		const text = `## Dough ->&dough\n\nMix @flour{500 g}.\n\n## Bake\n\nShape &dough{1/2 to 2/3}.\n`;
		const [warning] = quantityWarnings(text);
		expect(warning).toMatchObject({
			data: { reason: "notAQuantity" },
			message: expect.stringContaining('Quantity "1/2 to 2/3" of "dough"'),
		});
	});

	it("reads a composite parent with no quantity", () => {
		const text = source("Separate @yolks{2}<@eggs{6 (large)}.");
		const [warning] = quantityWarnings(text);
		expect(warning).toMatchObject({
			data: { reason: "notAQuantity" },
			message: expect.stringContaining('Quantity "6 (large)" of "eggs"'),
		});
		expect(text.slice(warning!.loc!.start, warning!.loc!.end)).toBe(
			"{6 (large)}",
		);
	});

	it("suggests the spaced ratio for a glued one", () => {
		const [warning] = quantityWarnings(
			source("Mix @flour{500 g} with @salt{2/100g @&flour}."),
		);
		expect(warning).toMatchObject({
			data: { reason: "gluedRatio", suggestion: "2 / 100g @&flour" },
			message: expect.stringContaining("Did you mean {2 / 100g @&flour}?"),
		});
	});

	it("reads a tool with no count, pointing a temperature to ^", () => {
		const [count, temperature] = quantityWarnings(
			source("Use a #pot{large} and the #oven{180 °C}."),
		);
		expect(count).toMatchObject({
			data: { reason: "cookwareCount" },
			message:
				'Quantity "large" of "pot" is not read: a tool takes a count only, with no unit (e.g. {2}). The tool is read with no count.',
		});
		expect(temperature).toMatchObject({
			data: { reason: "cookwareTemperature", suggestion: "^oven{180 °C}" },
			message: expect.stringContaining(
				"Write ^oven{180 °C} for the temperature.",
			),
		});
	});

	it("says it inside an alternative too", () => {
		expect(
			quantityWarnings(source("Use @oil{1 tbsp}|@butter{1 knob (soft)}.")).map(
				(w) => w.data,
			),
		).toEqual([{ reason: "notAQuantity" }]);
	});
});

describe("gluedRatio only when the spaced ratio reads", () => {
	it("falls back to notAQuantity when spacing the slash is not enough", () => {
		// Found by the fuzzer: the fix came back with the same warning.
		const [warning] = quantityWarnings(
			source("Mix @flour{500 g} with @&eggs{1/100g @&flour(}."),
		);
		expect(warning!.data).toEqual({ reason: "notAQuantity" });
	});

	it("falls back to notAQuantity when the spaced ratio is per nothing", () => {
		const [warning] = quantityWarnings(
			source("Weigh @flour{500 g}.", "Add @eggs{1/00g @&flour}."),
		);
		expect(warning!.data).toEqual({ reason: "notAQuantity" });
	});
});
