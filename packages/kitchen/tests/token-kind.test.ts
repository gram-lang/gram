import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "../src/core";
import { isUsage, tokenKind } from "../src/token-kind";
import type { ProcessedSection, ProcessedStep, StepToken } from "../src/types";

function firstSection(source: string): ProcessedSection {
	const section = compile(getAST(source)).sections[0];
	if (!section) throw new Error("no section");
	return section;
}

function stepTokens(section: ProcessedSection): StepToken[] {
	return section.steps
		.filter((s): s is ProcessedStep => s.type === "step")
		.flatMap((s) => s.content);
}

function kinds(source: string): string[] {
	const section = firstSection(source);
	return stepTokens(section)
		.filter((t) => typeof t !== "string")
		.map((t) => tokenKind(t, section));
}

describe("tokenKind", () => {
	it("names every kind of step token", () => {
		expect(
			kinds(
				"## Bake\n\nMix @flour{500g} in a #bowl, add &dough{200g}, bake ~{20 min} at ^{180°C} until ={golden} // note\n",
			),
		).toEqual([
			"ingredient",
			"cookware",
			"reference",
			"timer",
			"temperature",
			"checkpoint",
			"comment",
		]);
	});

	it("reads a bare string as text", () => {
		const section = firstSection("Mix @flour.\n");
		expect(tokenKind("Mix ", section)).toBe("text");
	});

	it("tells an ingredient from cookware sharing its id", () => {
		const section = firstSection("Heat @pan{1} in a #pan.\n");
		expect(section.ingredients[0]?.id).toBe("pan");
		expect(section.cookware[0]?.id).toBe("pan");
		expect(kinds("Heat @pan{1} in a #pan.\n")).toEqual([
			"ingredient",
			"cookware",
		]);
	});

	it("classifies the section lists themselves", () => {
		const section = firstSection("Heat @pan{1} in a #pan.\n");
		expect(section.ingredients.map((u) => tokenKind(u, section))).toEqual([
			"ingredient",
		]);
		expect(section.cookware.map((u) => tokenKind(u, section))).toEqual([
			"cookware",
		]);
	});

	it("names an alternative group, and its options by their kind", () => {
		const section = firstSection(
			"Whisk with #whisk|#fork, then add @butter{50g}|@margarine{50g}.\n",
		);
		const groups = stepTokens(section).filter(
			(t) => typeof t !== "string" && t.type === "alternative",
		);
		expect(groups.map((g) => tokenKind(g, section))).toEqual([
			"alternative",
			"alternative",
		]);
		const options = groups.flatMap((g) =>
			typeof g !== "string" && "options" in g && g.options ? g.options : [],
		);
		expect(options.map((o) => tokenKind(o, section))).toEqual([
			"cookware",
			"cookware",
			"ingredient",
			"ingredient",
		]);
	});

	it("follows a cookware list that grows after a first read", () => {
		const section = firstSection("Heat a #pan, then @butter{10g} in a #pot.\n");
		const [pan, pot] = section.cookware;
		if (!pan || !pot) throw new Error("expected two pieces of cookware");
		const cookware = [pan];
		expect(tokenKind(pot, { cookware })).toBe("ingredient");
		cookware.push(pot);
		expect(tokenKind(pot, { cookware })).toBe("cookware");
	});
});

describe("isUsage", () => {
	it("keeps mentions and leaves out text, declarations and timers", () => {
		const tokens = stepTokens(
			firstSection("Mix @flour{500g} in a #bowl ~{5 min} ->&dough\n"),
		);
		const declaration = tokens.find(
			(t) => typeof t !== "string" && t.type === "declaration",
		);
		expect(declaration).toBeDefined();
		expect(isUsage(declaration)).toBe(false);
		expect(tokens.filter(isUsage).map((t) => t.id)).toEqual(["flour", "bowl"]);
	});
});
