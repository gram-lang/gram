import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "../src/index";

// Trailing punctuation inside a braced name (`@red berries.{}`) is not part
// of the name: the registry drops it, and the step text keeps it right after
// the token so the sentence still reads "red berries. with sugar." (#465).
const compileStep = (step: string, before = "") => {
	const source = `---\ntitle: T\n---\n\n${before}## Prep\n\n${step}\n`;
	const result = compile(getAST(source));
	const steps = result.sections.at(-1)?.steps ?? [];
	const first = steps[0];
	return {
		result,
		content: first && first.type === "step" ? first.content : [],
	};
};

describe("trailing punctuation in braced names", () => {
	it("keeps the punctuation in the text after an ingredient", () => {
		const { result, content } = compileStep("Mix @red berries.{} with sugar.");
		expect(content).toEqual([
			"Mix ",
			expect.objectContaining({ id: "red-berries" }),
			". with sugar.",
		]);
		expect(result.registry.ingredients["red-berries"]?.name).toBe(
			"red berries",
		);
		expect(result.warnings).toEqual([]);
	});

	it("keeps the punctuation at the end of a step", () => {
		const { result, content } = compileStep("Add @salt?{1 g}");
		expect(content).toEqual([
			"Add ",
			expect.objectContaining({ id: "salt", qty: 1, unit: "g" }),
			"?",
		]);
		expect(result.warnings).toEqual([]);
	});

	it("does not add a space when the text was glued to the token", () => {
		const { content } = compileStep("Mix @red berries.{}, then rest.");
		expect(content).toEqual([
			"Mix ",
			expect.objectContaining({ id: "red-berries" }),
			"., then rest.",
		]);
	});

	it("keeps the punctuation after cookware", () => {
		const { result, content } = compileStep("Heat #large pan.{} gently.");
		expect(content).toEqual([
			"Heat ",
			expect.objectContaining({ id: "large-pan" }),
			". gently.",
		]);
		expect(result.warnings).toEqual([]);
	});

	it("keeps the punctuation before another token", () => {
		const { content } = compileStep("Mix @red berries.{} @sugar{}");
		expect(content).toEqual([
			"Mix ",
			expect.objectContaining({ id: "red-berries" }),
			". ",
			expect.objectContaining({ id: "sugar" }),
		]);
	});

	it("keeps the punctuation after a repeated ingredient", () => {
		const { result, content } = compileStep(
			"Mix @flour{500 g}, then dust with @&flour.{} now.",
		);
		expect(content.slice(-2)).toEqual([
			expect.objectContaining({ id: "flour" }),
			". now.",
		]);
		expect(result.warnings).toEqual([]);
	});

	it("keeps the punctuation after a reference", () => {
		const { result, content } = compileStep(
			"Shape &dough.{} now.",
			"## Dough ->&dough\n\nMix @flour{500 g}.\n\n",
		);
		expect(content).toEqual([
			"Shape ",
			expect.objectContaining({ id: "dough" }),
			". now.",
		]);
		expect(result.warnings).toEqual([]);
	});

	it("leaves names without trailing punctuation untouched", () => {
		const { content } = compileStep("Mix @salt{} with sugar.");
		expect(content).toEqual([
			"Mix ",
			expect.objectContaining({ id: "salt" }),
			"with sugar.",
		]);
	});
});
