import { describe, expect, it } from "bun:test";
import { ASTNodeType, getAST } from "../src/index";

// The only temperature of a one-step recipe.
// biome-ignore lint/suspicious/noExplicitAny: walking a parsed AST in tests.
function temperature(src: string): any {
	const ast = getAST(`## T\n\n${src}\n`);
	// biome-ignore lint/suspicious/noExplicitAny: walking a parsed AST in tests.
	return (ast.children[0] as any).children[0].children.find(
		// biome-ignore lint/suspicious/noExplicitAny: walking a parsed AST in tests.
		(c: any) => c.type === ASTNodeType.Temperature,
	);
}

// A minus sign glued to the number of a temperature (1.7).
describe("a temperature below zero", () => {
	it.each([
		["^{-18°C}", -18, "-18"],
		["^{−18°C}", -18, "−18"],
		["^{-0,5°C}", -0.5, "-0,5"],
	])("reads %s", (written, value, text) => {
		const t = temperature(`Freeze at ${written}.`);
		expect(t.value).toEqual({ type: "single", value, text });
		expect(t.unit).toBe("°C");
		expect(t.text).toBeUndefined();
	});

	it("negates a fraction whole", () => {
		expect(temperature("At ^{-1 1/2 °C}.").value).toEqual({
			type: "fraction",
			value: -1.5,
			numerator: -3,
			denominator: 2,
			text: "-1 1/2",
		});
	});

	it("reads -0 as 0", () => {
		expect(Object.is(temperature("At ^{-0°C}.").value.value, 0)).toBe(true);
	});

	it.each([
		"^{-20--18°C}",
		"^{-20 - -18°C}",
	])("reads the range %s, separated by the first hyphen after a number", (written) => {
		const t = temperature(`Store at ${written}.`);
		expect(t.value.range).toEqual({ min: -20, max: -18 });
		expect(t.value.value).toBe(-19);
	});

	it("reads a range from below zero up", () => {
		expect(temperature("At ^{-5-0°C}.").value.range).toEqual({
			min: -5,
			max: 0,
		});
	});

	it("keeps a positive temperature as before", () => {
		expect(temperature("At ^{350-375°F}.").value).toEqual({
			type: "range",
			value: 362.5,
			range: { min: 350, max: 375 },
			text: "350-375",
		});
	});

	it.each([
		"^{- 5°C}",
		"^{-high}",
		"^{minus 18°C}",
	])("keeps %s in words", (written) => {
		const t = temperature(`At ${written}.`);
		expect(t.value).toBeUndefined();
		expect(t.text).toBe(written.slice(2, -1));
	});

	it("keeps the unit and the note", () => {
		const t = temperature("Churn to ^sorbet{-6°C}(core).");
		expect(t).toMatchObject({ name: "sorbet", unit: "°C", note: "core" });
		expect(t.value.value).toBe(-6);
	});

	it("leaves every other quantity unsigned", () => {
		// Kept as written (INVALID_QUANTITY in the compiler), never a negative amount.
		const ast = getAST("## T\n\nAdd @salt{-5 g}.\n") as any;
		const salt = ast.children[0].children[0].children[1];
		expect(salt.quantity).toMatchObject({
			type: "TextQuantity",
			value: "-5 g",
		});
	});
});
