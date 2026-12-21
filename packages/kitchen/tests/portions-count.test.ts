import { describe, expect, it } from "bun:test";
import {
	type FrontmatterCount,
	guaranteedPortions,
	guaranteedPortionsFactor,
	readFrontmatterCount,
	scaleFrontmatterCount,
	stepGuaranteedPortions,
	wholePortions,
} from "../src/frontmatter";

const count = (value: string): FrontmatterCount => {
	const c = readFrontmatterCount(value);
	if (!c) throw new Error(`unreadable count ${value}`);
	return c;
};

describe("guaranteed portions (RFC format 2, 4.2.1)", () => {
	it("are the low bound of a range, the value of a single count", () => {
		expect(guaranteedPortions(count("6-7"))).toBe(6);
		expect(guaranteedPortions(count("4"))).toBe(4);
	});

	it("give a factor that fixes the low bound of a range", () => {
		expect(guaranteedPortionsFactor(count("6-7"), 8)).toBeCloseTo(4 / 3, 12);
		expect(guaranteedPortionsFactor(count("6-7"), 12)).toBe(2);
	});

	it("give target / value on a single count, as before", () => {
		expect(guaranteedPortionsFactor(count("4"), 6)).toBe(1.5);
		expect(guaranteedPortionsFactor(count("4"), 2.5)).toBe(0.625);
	});

	it("step by one whole guaranteed portion, never under 1", () => {
		expect(stepGuaranteedPortions(6, 1)).toBe(7);
		expect(stepGuaranteedPortions(6, -1)).toBe(5);
		// A decimal count reaches the next whole portion first.
		expect(stepGuaranteedPortions(6.5, 1)).toBe(7);
		expect(stepGuaranteedPortions(6.5, -1)).toBe(6);
		expect(stepGuaranteedPortions(1, -1)).toBe(1);
		expect(stepGuaranteedPortions(0.5, 1)).toBe(1);
	});
});

describe("scaleFrontmatterCount", () => {
	it("multiplies each bound and rounds it as a quantity", () => {
		expect(scaleFrontmatterCount(count("6-7"), 2)).toEqual({
			kind: "range",
			min: 12,
			max: 14,
		});
		expect(scaleFrontmatterCount(count("6-7"), 4 / 3)).toEqual({
			kind: "range",
			min: 8,
			max: 9.33,
		});
		expect(scaleFrontmatterCount(count("4"), 1.5)).toEqual({
			kind: "single",
			value: 6,
		});
	});
});

describe("wholePortions (what a view shows after a scale)", () => {
	it("counts whole portions of the upper bound", () => {
		expect(wholePortions(count("8-9.33"))).toEqual({
			kind: "range",
			min: 8,
			max: 9,
		});
	});

	it("collapses to one number when the whole count equals the low bound", () => {
		// `6-6.5` targeted at 7 gives 7 to 7.58.
		expect(wholePortions(count("7-7.58"))).toEqual({
			kind: "single",
			value: 7,
		});
	});

	it("keeps a single count and whole bounds as they are", () => {
		expect(wholePortions(count("4.5"))).toEqual({ kind: "single", value: 4.5 });
		expect(wholePortions(count("12-14"))).toEqual({
			kind: "range",
			min: 12,
			max: 14,
		});
	});

	it("walks 6-7 one guaranteed portion at a time", () => {
		const base = count("6-7");
		const shown: string[] = [];
		let n = guaranteedPortions(base);
		for (let i = 0; i < 6; i++) {
			n = stepGuaranteedPortions(n, 1);
			const factor = guaranteedPortionsFactor(base, n);
			const c = wholePortions(scaleFrontmatterCount(base, factor));
			shown.push(c.kind === "range" ? `${c.min}-${c.max}` : `${c.value}`);
		}
		expect(shown).toEqual(["7-8", "8-9", "9-10", "10-11", "11-12", "12-14"]);
	});
});
