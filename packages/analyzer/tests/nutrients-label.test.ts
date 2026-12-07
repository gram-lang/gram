import { describe, expect, it } from "bun:test";
import {
	kcalToKj,
	NUTRIENTS,
	REFERENCE_INTAKES,
	referenceIntakePercent,
	saltFromSodium,
} from "../src/nutrients";

describe("the label rules of the nutrients", () => {
	it("turns sodium into salt, to two decimals", () => {
		expect(saltFromSodium(400)).toBe(1);
		expect(saltFromSodium(2)).toBe(0.01);
		expect(saltFromSodium(0)).toBe(0);
	});

	it("writes energy in kilojoules", () => {
		expect(kcalToKj(100)).toBe(418);
		expect(kcalToKj(2000)).toBe(8368);
	});

	it("keys the reference intakes by nutrient, salt in place of sodium", () => {
		const keys = new Set<string>(NUTRIENTS.map((n) => n.key));
		keys.delete("sodium");
		keys.add("salt");
		for (const key of Object.keys(REFERENCE_INTAKES)) {
			expect(keys.has(key)).toBe(true);
		}
	});

	it("gives a share of the reference intake, or nothing without one", () => {
		expect(referenceIntakePercent("calories", 500)).toBe(25);
		expect(referenceIntakePercent("salt", 1.5)).toBe(25);
		expect(referenceIntakePercent("fiber", 10)).toBeUndefined();
		expect(referenceIntakePercent("unknown", 10)).toBeUndefined();
	});
});
