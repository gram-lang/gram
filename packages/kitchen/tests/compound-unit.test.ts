import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile, WarningCode } from "../src/index";

function unitWarnings(quantity: string) {
	const result = compile(getAST(`## Mix\n\nAdd @flour{${quantity}}.\n`));
	return result.warnings.filter((w) => w.code === WarningCode.INVALID_UNIT);
}

describe("a unit that reads as two quantities", () => {
	it("is flagged when a known unit, a number and another known unit follow", () => {
		for (const quantity of [
			"1 cup 5 tbsp",
			"1 kg 200 g",
			"1 cup 5tbsp",
			"2 c.à.s 1 c.à.c",
		]) {
			const warnings = unitWarnings(quantity);
			expect(warnings).toHaveLength(1);
			expect(warnings[0]?.message).toContain("reads as two quantities");
			expect(warnings[0]?.message).toContain('of "flour"');
		}
	});

	it("is not flagged for a unit that a number only describes (a tin of 400 g)", () => {
		// Its number is still not read: `numberInUnit` says so (#472).
		for (const quantity of ["1 boîte de 400 g", "2 boîtes 400 g"]) {
			expect(unitWarnings(quantity).map((w) => w.data)).toEqual([
				{ reason: "numberInUnit" },
			]);
		}
	});

	it("offers no sum when the number is glued to a mark no unit starts with (5' tbsp)", () => {
		// `{1 cup + 5' tbsp}` does not parse: offering it as the sum to write
		// would turn the warning's quick fix into a syntax error.
		for (const quantity of [
			"1 cup 5' tbsp",
			"1 cup 5'tbsp",
			"1 cup 5’ tbsp",
			"1 cup 5. tbsp",
		]) {
			const warnings = unitWarnings(quantity);
			expect(warnings).toHaveLength(1);
			expect(warnings[0]?.data).toEqual({ reason: "twoQuantities" });
		}
		expect(unitWarnings("1 cup 5tbsp")[0]?.data).toEqual({
			reason: "twoQuantities",
			suggestion: "cup + 5tbsp",
		});
	});

	it("is not flagged for a multi-word unit or a plain quantity", () => {
		for (const quantity of ["3 fl oz", "2 c. à soupe", "200 g", "1 3/4 cup"]) {
			expect(unitWarnings(quantity)).toHaveLength(0);
		}
	});
});

describe("a unit that hides a quantity", () => {
	it("is flagged when there is no number in front but one inside (about 200g)", () => {
		for (const quantity of ["about 200g", "environ 200 g", "about 2 cups"]) {
			const warnings = unitWarnings(quantity);
			expect(warnings).toHaveLength(1);
			expect(warnings[0]?.message).toContain("hides a quantity");
		}
	});

	it("is not flagged for words a cook means as such, with no number", () => {
		for (const quantity of ["une pincée", "to taste", "a few"]) {
			expect(unitWarnings(quantity)).toHaveLength(0);
		}
	});

	it("leaves a counted unit described by a weight alone (2 8oz tins)", () => {
		expect(unitWarnings("2 8oz tins")).toHaveLength(0);
		expect(unitWarnings("1 boîte de 400 g")[0]?.data).toEqual({
			reason: "numberInUnit",
		});
	});
});
