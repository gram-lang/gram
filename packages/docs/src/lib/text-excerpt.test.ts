import { describe, expect, it } from "bun:test";
import { matchText, projectText, TextExcerptError } from "./text-excerpt";

const NBSP = " ";

const OUTPUT = [
	"# Bread",
	"",
	"## Ingredients",
	"",
	`- 500${NBSP}g flour`,
	`- 350${NBSP}g water`,
	`- 10${NBSP}g salt`,
	"",
	"## Steps",
	"",
	"1. Mix the flour and the water.",
	"",
	"2. Add the salt.",
	"",
].join("\n");

const kinds = (excerpt: string, actual = OUTPUT) =>
	matchText(excerpt, actual).map((m) => `${m.kind} ${m.line}`);

/** Projection always produces a block that matches, and is stable. */
function roundTrip(excerpt: string, actual = OUTPUT): string {
	const projected = projectText(excerpt, actual);
	expect(projected).not.toBeNull();
	expect(matchText(projected as string, actual)).toEqual([]);
	expect(projectText(projected as string, actual)).toBe(projected);
	return projected as string;
}

describe("matchText", () => {
	it("accepts a slice anywhere in the output: its start and end are free", () => {
		expect(kinds("## Steps")).toEqual([]);
		expect(kinds(`- 350${NBSP}g water\n- 10${NBSP}g salt`)).toEqual([]);
		expect(kinds(OUTPUT)).toEqual([]);
	});

	it("accepts slices in order, with `...` alone on a line between them", () => {
		expect(kinds(`# Bread\n...\n## Steps`)).toEqual([]);
		expect(kinds(`# Bread\n  ...  \n## Steps`)).toEqual([]);
	});

	it("allows `...` at the start or the end of the block", () => {
		expect(kinds("...\n## Steps\n...")).toEqual([]);
		expect(kinds("...\n...\n## Steps")).toEqual([]);
	});

	it("ignores trailing spaces and tabs, on both sides", () => {
		expect(kinds("## Steps  \t")).toEqual([]);
		expect(kinds("## Steps", "## Steps   \n")).toEqual([]);
		expect(kinds("## Steps\r\n", "## Steps\r\n")).toEqual([]);
	});

	it("does not compare blank lines at the edges of a slice", () => {
		expect(
			kinds(
				`\n\n- 10${NBSP}g salt\n\n...\n\n1. Mix the flour and the water.\n`,
			),
		).toEqual([]);
	});

	it("compares the lines between the edges exactly", () => {
		expect(kinds("## Ingredients\n- 500 g flour")).toEqual(["missing 2"]);
	});

	it("reports the first line that differs, with its output line", () => {
		const [mismatch] = matchText(
			`## Ingredients\n\n- 550${NBSP}g flour`,
			OUTPUT,
		);
		expect(mismatch.kind).toBe("missing");
		expect(mismatch.line).toBe(3);
		expect(mismatch.message).toBe(
			'block line 3: expected "- 550⍽g flour", the output has "- 500⍽g flour" (output line 5) (⍽ = U+00A0)',
		);
	});

	it("shows a missing no-break space", () => {
		const [mismatch] = matchText("- 500 g flour\n- 350 g water", OUTPUT);
		expect(mismatch.message).toContain('expected "- 500 g flour"');
		expect(mismatch.message).toContain('the output has "- 500⍽g flour"');
		expect(mismatch.message).toContain("⍽ = U+00A0");
	});

	it("shows other invisible spaces by code point", () => {
		const [mismatch] = matchText("a b", "a b");
		expect(mismatch.message).toContain('"a<U+202F>b"');
	});

	it("reports a slice that is not in the output at all", () => {
		const [mismatch] = matchText("Keep it cool.", OUTPUT);
		expect(mismatch.kind).toBe("missing");
		expect(mismatch.message).toBe(
			'block line 1: "Keep it cool." is not in the output',
		);
	});

	it("reports a slice that runs past the end of the output", () => {
		const [mismatch] = matchText("2. Add the salt.\n\n3. Bake.", OUTPUT);
		expect(mismatch.line).toBe(3);
		expect(mismatch.message).toBe(
			'block line 3: expected "3. Bake.", the output ends there',
		);
	});

	it("reports a slice moved before the slice above it", () => {
		expect(kinds("## Steps\n...\n## Ingredients")).toEqual(["order 3"]);
	});

	it("keeps checking the slices after a missing one", () => {
		expect(kinds("Keep it cool.\n...\nServe warm.\n...\n## Steps")).toEqual([
			"missing 1",
			"missing 3",
		]);
	});

	it("needs at least one line besides `...`", () => {
		expect(() => matchText("...", OUTPUT)).toThrow(TextExcerptError);
		expect(() => matchText("\n...\n\n", OUTPUT)).toThrow(TextExcerptError);
	});
});

describe("projectText", () => {
	it("keeps a block that matches as written, trailing spaces included", () => {
		const block = "## Steps  \n...\n2. Add the salt.";
		expect(projectText(block, OUTPUT)).toBe(block);
	});

	it("rewrites a changed value between identical anchors", () => {
		const block = `## Ingredients\n\n- 550${NBSP}g flour\n- 350${NBSP}g water`;
		expect(roundTrip(block)).toBe(
			`## Ingredients\n\n- 500${NBSP}g flour\n- 350${NBSP}g water`,
		);
	});

	it("adds the no-break spaces the renderer writes", () => {
		expect(roundTrip("- 500 g flour\n- 350 g water\n- 10 g salt")).toBe(
			`- 500${NBSP}g flour\n- 350${NBSP}g water\n- 10${NBSP}g salt`,
		);
	});

	it("takes in lines the output added between the anchors", () => {
		expect(roundTrip(`- 500${NBSP}g flour\n- 10${NBSP}g salt`)).toBe(
			`- 500${NBSP}g flour\n- 350${NBSP}g water\n- 10${NBSP}g salt`,
		);
	});

	it("drops lines the output removed between the anchors", () => {
		const output = OUTPUT.replace(`- 350${NBSP}g water\n`, "");
		expect(
			roundTrip(
				`- 500${NBSP}g flour\n- 350${NBSP}g water\n- 10${NBSP}g salt`,
				output,
			),
		).toBe(`- 500${NBSP}g flour\n- 10${NBSP}g salt`);
	});

	it("re-anchors on the closest lines when an anchor itself changed", () => {
		expect(roundTrip("1. Mix the flour and water.\n\n2. Add salt.")).toBe(
			"1. Mix the flour and the water.\n\n2. Add the salt.",
		);
	});

	it("prefers the span closest to the slice's length among repeated anchors", () => {
		const output = "a\nx\nb\nc\na\nb";
		expect(roundTrip("a\n?\nb", output)).toBe("a\nx\nb");
		expect(roundTrip("c\n?\nb", output)).toBe("c\na\nb");
	});

	it("keeps `...` lines and the blank lines around them as written", () => {
		const block = "...\n\n# Bread\n\n  ...\n\n- 500 g flour\n\n...";
		expect(roundTrip(block)).toBe(
			`...\n\n# Bread\n\n  ...\n\n- 500${NBSP}g flour\n\n...`,
		);
	});

	it("re-anchors every changed slice, in order", () => {
		const block = "- 500 g flour\n...\n1. Mix the flour and water.";
		expect(roundTrip(block)).toBe(
			`- 500${NBSP}g flour\n...\n1. Mix the flour and the water.`,
		);
	});

	it("gives up when an anchor cannot be found", () => {
		expect(projectText("## Notes\n\nKeep it cool.", OUTPUT)).toBeNull();
	});

	it("gives up on a slice moved before the slice above it", () => {
		expect(projectText("## Steps\n...\n## Ingredients ", OUTPUT)).toBeNull();
	});

	it("writes the output's lines without their trailing spaces", () => {
		expect(roundTrip("Line  one\nline two", "Line one  \nline two\t")).toBe(
			"Line one\nline two",
		);
	});
});
