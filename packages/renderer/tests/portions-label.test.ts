import { describe, expect, it } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import { portionsLabel } from "../src/shared/portions";
import { toHTML } from "../src/views/recipe/html";

// The portions in words, as the run sheet, the text view and the basis of
// the nutrition table write them: the word agrees with the count, as the
// hero bar's stepper already did (`portionsUnit`).
function recipe(portions: string, scaleFactor?: number) {
	const result = compile(
		getAST(`---\nportions: ${portions}\n---\n\nMix @flour{200%g}.\n`),
	);
	if (scaleFactor !== undefined) Object.assign(result, { scaleFactor });
	return result;
}

describe("portionsLabel", () => {
	it("writes one portion in the singular", () => {
		expect(portionsLabel(recipe("1"))).toBe("1 portion");
		expect(portionsLabel(recipe("1"), "fr")).toBe("1 portion");
	});

	it("writes several portions in the plural", () => {
		expect(portionsLabel(recipe("4"))).toBe("4 portions");
		expect(portionsLabel(recipe("4"), "fr")).toBe("4 portions");
	});

	it("follows the plural rule of the language for a fraction", () => {
		// French puts 1,5 in the singular, English puts 1.5 in the plural.
		expect(portionsLabel(recipe("1.5"))).toBe("1.5 portions");
		expect(portionsLabel(recipe("1.5"), "fr")).toBe("1.5 portion");
	});

	it("agrees once the recipe is scaled", () => {
		expect(portionsLabel(recipe("1", 0.5))).toBe("1 portion (×0.5)");
		expect(portionsLabel(recipe("4", 1.5), "fr")).toBe("4 portions (×1,5)");
	});
});

describe("portionsLabel on a range (RFC format 2, 4.2.1)", () => {
	it("agrees with the upper bound", () => {
		expect(portionsLabel(recipe("1-2"))).toBe("1-2 portions");
		expect(portionsLabel(recipe("1-2"), "fr")).toBe("1-2 portions");
		expect(portionsLabel(recipe("6-7"))).toBe("6-7 portions");
	});

	it("keeps the bounds as written when the recipe is not scaled", () => {
		expect(portionsLabel(recipe("6-7.5"))).toBe("6-7.5 portions");
	});

	it("counts whole portions of the upper bound once scaled", () => {
		// `6-7` aimed at 8 guaranteed portions: the JSON keeps `8-9.33`.
		expect(portionsLabel(recipe("8-9.33", 4 / 3))).toBe("8-9 portions (×1.33)");
		expect(portionsLabel(recipe("12-14", 2))).toBe("12-14 portions (×2)");
	});

	it("writes one number when the whole count is the low bound", () => {
		// `6-6.5` aimed at 7: 7 to 7.58.
		expect(portionsLabel(recipe("7-7.58", 7 / 6.5))).toBe("7 portions (×1.08)");
		expect(portionsLabel(recipe("0.5-1.5", 0.5))).toBe("0.5-1 portion (×0.5)");
	});
});

describe("hero bar portions on a range", () => {
	it("shows whole portions of the upper bound and agrees with it", () => {
		const html = toHTML(recipe("8-9.33", 4 / 3));
		expect(html).toContain("<strong>8-9</strong> portions");
		expect(toHTML(recipe("1-2"))).toContain("<strong>1-2</strong> portions");
	});
});
