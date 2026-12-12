import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import {
	type ProcessedTemperature,
	WarningCode,
	celsiusToFahrenheit,
	compile,
	convertTemperature,
	fahrenheitToCelsius,
	normalizeTemperatureUnit,
	roundTemperature,
	temperatureCelsius,
	toCelsius,
} from "../src/index";

const compileStep = (step: string) => compile(getAST(`## Bake\n\n${step}\n`));

const temperatureOf = (step: string) => {
	const result = compileStep(step);
	const temp = result.sections[0]?.steps[0]?.content.find(
		(c): c is ProcessedTemperature =>
			typeof c === "object" &&
			c !== null &&
			"type" in c &&
			c.type === "temperature",
	);
	if (!temp) throw new Error(`no temperature in ${step}`);
	return { temp, warnings: result.warnings };
};

describe("roundTemperature", () => {
	it("rounds halves away from zero, on both sides", () => {
		expect(roundTemperature(1.005 * 1000, 0)).toBe(1005);
		expect(roundTemperature(0.125, 2)).toBe(0.13);
		expect(roundTemperature(-0.125, 2)).toBe(-0.13);
		expect(roundTemperature(2.5, 0)).toBe(3);
		expect(roundTemperature(-2.5, 0)).toBe(-3);
	});

	it("never yields a negative zero", () => {
		expect(Object.is(roundTemperature(-0.001, 2), 0)).toBe(true);
		expect(Object.is(roundTemperature(-0, 1), 0)).toBe(true);
	});

	it("removes the floating point noise", () => {
		expect(roundTemperature(fahrenheitToCelsius(87.8), 2)).toBe(31);
	});
});

describe("conversions", () => {
	it("convert both ways, without rounding", () => {
		expect(fahrenheitToCelsius(212)).toBe(100);
		expect(celsiusToFahrenheit(180)).toBe(356);
		expect(fahrenheitToCelsius(350)).toBeCloseTo(176.6667, 4);
		expect(convertTemperature(180, "°C", "°C")).toBe(180);
		expect(convertTemperature(356, "°F", "°C")).toBe(180);
	});

	it("normalize the written unit", () => {
		expect(normalizeTemperatureUnit("c")).toBe("°C");
		expect(normalizeTemperatureUnit(" °f ")).toBe("°F");
		expect(normalizeTemperatureUnit("K")).toBeNull();
		expect(normalizeTemperatureUnit(null)).toBeNull();
	});

	it("toCelsius refuses what is not finite", () => {
		expect(toCelsius(Number.POSITIVE_INFINITY, "°C")).toBeNull();
		expect(toCelsius(1e308, "°F")).toBeNull();
		expect(toCelsius(180, "K")).toBeNull();
		expect(toCelsius(0, "°F")).toBe(-17.78);
	});
});

describe("ProcessedTemperature.celsius", () => {
	it.each([
		["^{0°C}", 0],
		["^{100°C}", 100],
		["^{180°C}", 180],
		["^{32°F}", 0],
		["^{212°F}", 100],
		["^{350°F}", 176.67],
		["^{87.8°F}", 31],
		["^{54.5°C}", 54.5],
		["^{0°F}", -17.78],
		["^{180 1/2 °C}", 180.5],
		["^{180,5 c}", 180.5],
		["^{350f}", 176.67],
		["^{180 c}", 180],
		["^{-18°C}", -18],
		["^{−18°C}", -18],
		["^{-4°F}", -20],
		["^{-0°C}", 0],
		["^{-1 1/2 °C}", -1.5],
	])("%s is %p °C", (written, celsius) => {
		const { temp } = temperatureOf(`Bake at ${written}.`);
		expect(temp.celsius).toBe(celsius);
		expect(Object.is(temp.celsius, -0)).toBe(false);
		expect(temp.celsiusRange).toBeUndefined();
	});

	it("gives the bounds of a range, the middle from the exact value", () => {
		const { temp } = temperatureOf("Bake at ^{350-375°F}.");
		expect(temp.celsius).toBe(183.61);
		expect(temp.celsiusRange).toEqual({ min: 176.67, max: 190.56 });
	});

	it("keeps the name and the note", () => {
		const { temp } = temperatureOf("Bake at ^oven{180°C}(fan).");
		expect(temp).toMatchObject({ name: "oven", celsius: 180, note: "fan" });
	});

	it.each([
		["^{vif}", undefined],
		["^{- 5°C}", undefined],
		["^{180}", WarningCode.MISSING_UNIT],
		["^{180K}", WarningCode.INVALID_UNIT],
		["^{1/0 °C}", undefined],
	])("is omitted on %s", (written, code) => {
		const { temp, warnings } = temperatureOf(`Bake at ${written}.`);
		expect(temp.celsius).toBeUndefined();
		expect(temp.celsiusRange).toBeUndefined();
		if (code) expect(warnings.map((w) => w.code)).toContain(code);
	});

	it("reads a minus sign glued to the number (1.7)", () => {
		const { temp } = temperatureOf("Store at ^{-20 - -18°C}.");
		expect(temp.celsius).toBe(-19);
		expect(temp.celsiusRange).toEqual({ min: -20, max: -18 });
		expect(temperatureOf("Store at ^{-20--18°C}.").temp.celsiusRange).toEqual({
			min: -20,
			max: -18,
		});
	});

	it("keeps a spaced sign in words", () => {
		const { temp } = temperatureOf("Freeze at ^{- 5°C}.");
		expect(temp.text).toBe("- 5°C");
	});

	it.each([
		["^{-18}", WarningCode.MISSING_UNIT],
		["^{-18K}", WarningCode.INVALID_UNIT],
	])("warns on %s as on its positive form", (written, code) => {
		const { warnings } = temperatureOf(`Freeze at ${written}.`);
		expect(warnings.map((w) => w.code)).toContain(code);
	});
});

describe("temperatureCelsius", () => {
	it("reads the canonical fields when present", () => {
		expect(temperatureCelsius({ celsius: 180, unit: "°C" })).toEqual({
			celsius: 180,
		});
	});

	it("recomputes from quantity and unit on a JSON compiled before 1.7", () => {
		expect(
			temperatureCelsius({
				quantity: {
					type: "range",
					value: 362.5,
					range: { min: 350, max: 375 },
				},
				unit: "°F",
			}),
		).toEqual({ celsius: 183.61, celsiusRange: { min: 176.67, max: 190.56 } });
	});

	it("is null for words or an unknown unit", () => {
		expect(temperatureCelsius({ unit: "°C" })).toBeNull();
		expect(
			temperatureCelsius({
				quantity: { type: "single", value: 180 },
				unit: "K",
			}),
		).toBeNull();
	});
});
