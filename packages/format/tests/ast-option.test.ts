import { beforeEach, describe, expect, it, mock } from "bun:test";
import * as parser from "@gram-lang/parser";

// Counts the formatter's own parses. The real function is captured before the
// mock: `mock.module` rewrites the namespace already imported.
const realGetAST = parser.getAST;
let parses = 0;
mock.module("@gram-lang/parser", () => ({
	...parser,
	getAST: (source: string) => {
		parses++;
		return realGetAST(source);
	},
}));

const { formatGram } = await import("../src/index");

/** Inputs the repairs (rules 6-8) leave as they are. */
const UNREPAIRED: Record<string, string> = {
	canonical:
		"---\ntitle: Pâte\n---\n\n## Pâte\n\n[Mix] the @flour{500g} and @water{300g}.\n\n[Knead] for ~{10 min}.\n",
	"element rules":
		"## Pâte\n\n[Mix] the @Flour{ 500.0 g } and @water {300g}.\n",
	"whitespace rules": "## Pâte  \n\n\n\n[Mix]\tthe @flour{500g}.",
	"fenced block read as a step":
		"---\n/* a comment */\n---\n\n[Mix] the @flour{5g}.\n",
};

/** Inputs the repairs change: the source's AST no longer stands for them. */
const REPAIRED: Record<string, string> = {
	"spaced composite": "## Pâte\n\n[Mix] the @flour{500g} < @salt{5g}.\n",
	"header spacing": "##Pâte\n\n[Mix] the @flour{500g}.\n",
};

describe("formatGram(source, { ast })", () => {
	beforeEach(() => {
		parses = 0;
	});

	for (const [name, source] of Object.entries(UNREPAIRED)) {
		it(`skips its own parse when the repairs change nothing (${name})`, () => {
			const expected = formatGram(source);
			const ast = realGetAST(source);
			const before = structuredClone(ast);
			parses = 0;
			expect(formatGram(source, { ast })).toEqual(expected);
			expect(parses).toBe(0);
			// Read, never changed: the caller's AST is still its source's.
			expect(ast).toEqual(before);
		});
	}

	for (const [name, source] of Object.entries(REPAIRED)) {
		it(`parses the repaired text when the repairs change it (${name})`, () => {
			const expected = formatGram(source);
			expect(expected.content).not.toBe(source);
			const ast = realGetAST(source);
			parses = 0;
			expect(formatGram(source, { ast })).toEqual(expected);
			expect(parses).toBeGreaterThan(0);
		});
	}

	it("formats without an AST exactly as before", () => {
		const source = UNREPAIRED["element rules"] ?? "";
		expect(formatGram(source, {})).toEqual(formatGram(source));
	});
});
