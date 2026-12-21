import { describe, expect, it } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import { portionsLabel } from "../src/shared/portions";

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
