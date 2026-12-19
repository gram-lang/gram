import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { applyFix, lintCode, lintText, spanOf } from "./lint-helpers";

// The compiler's UNREAD_FRONTMATTER_LINE, as the editor shows it: a `---`
// block is always read (#383, #400, #453), each line left out is flagged
// where it is written. It replaces the lint layer's UNREAD_FRONTMATTER,
// which flagged the whole block once it had turned into step text.
const unread = (text: string) => lintCode("UNREAD_FRONTMATTER_LINE", text);

describe("UNREAD_FRONTMATTER_LINE in the editor", () => {
	it("flags a '# …' line on that line, keeps the other keys, and offers to remove it", () => {
		const text =
			"---\ntitle: Pâte à crêpes\n# Champs fonctionnels\nportions: 4\n---\n\nMélanger @farine{250 g}.\n";
		expect(getAST(text).meta).toEqual({
			title: "Pâte à crêpes",
			portions: "4",
		});
		const [d, ...rest] = unread(text);
		expect(rest).toEqual([]);
		expect(d!.severity).toBe("warning");
		expect(spanOf(text, d!)).toBe("# Champs fonctionnels");
		const [fix] = d!.fixes!;
		expect(fix!.title).toBe("Remove this line");
		expect(fix!.isPreferred).toBeUndefined();
		const fixed = applyFix(text, fix!);
		expect(fixed).toBe(
			"---\ntitle: Pâte à crêpes\nportions: 4\n---\n\nMélanger @farine{250 g}.\n",
		);
		expect(unread(fixed)).toEqual([]);
	});

	it("removes consecutive '#' lines together", () => {
		const text = "---\ntitle: X\n# a\n# b\n---\n\nMix.\n";
		const [d] = unread(text);
		expect(spanOf(text, d!)).toBe("# a\n# b");
		expect(d!.fixes![0]!.title).toBe("Remove these lines");
		expect(applyFix(text, d!.fixes![0]!)).toBe("---\ntitle: X\n---\n\nMix.\n");
	});

	it("flags an indented line, with no fix: removing it would lose data", () => {
		const text =
			"---\ntitle: Bread\ndensities:\n  - flour: 0.55\n---\n\nMix @flour{500 g}.\n";
		const [d] = unread(text);
		expect(spanOf(text, d!)).toBe("  - flour: 0.55");
		expect(d!.message).toContain("tags: [a, b]");
		expect(d!.fixes).toBeUndefined();
	});

	it("flags a dotted key and a nested value, with no fix", () => {
		const text =
			"---\ntitle: T\npublication.canonical: '/x/'\nindex: [{ a: 1, b: 2 }]\n---\n\nMix.\n";
		const spans = unread(text).map((d) => [spanOf(text, d), d.fixes]);
		expect(spans).toEqual([
			["publication.canonical: '/x/'", undefined],
			["[{ a: 1, b: 2 }]", undefined],
		]);
	});

	it("no longer reports MISSING_TITLE for a title written next to an unread line", () => {
		const codes = lintText("---\ntitle: X\n# note\n---\n\nMix @a{1}.\n").map(
			(d) => d.code,
		);
		expect(codes).toContain("UNREAD_FRONTMATTER_LINE");
		expect(codes).not.toContain("MISSING_TITLE");
	});

	it("reads the title of a frontmatter after a comment (#400)", () => {
		const codes = lintText(
			"// Family recipe\n---\ntitle: Pancakes\n---\n\nMix @a{1}.\n",
		).map((d) => d.code);
		expect(codes).not.toContain("MISSING_TITLE");
	});

	it("handles CRLF line breaks", () => {
		const text = "---\r\ntitle: X\r\n# note\r\n---\r\n\r\nMix @a{1}.\r\n";
		const [d] = unread(text);
		expect(spanOf(text, d!)).toBe("# note");
		expect(getAST(applyFix(text, d!.fixes![0]!)).meta).toEqual({ title: "X" });
		expect(unread(applyFix(text, d!.fixes![0]!))).toEqual([]);
	});

	it("does not flag a frontmatter that is read, a file without one, or one still being written", () => {
		expect(unread("---\ntitle: X\nportions: 4\n---\n\nMix.\n")).toEqual([]);
		expect(unread("---\ntitle: X\n\nportions: 4\n---\n\nMix.\n")).toEqual([]);
		expect(unread("## Prep\n\nMix.\n")).toEqual([]);
		expect(unread("---\ntitle: X\n# note\n")).toEqual([]);
		expect(unread("---\n---\n\nMix.\n")).toEqual([]);
	});

	it("ignores a '#' further down in the body", () => {
		expect(unread("---\ntitle: X\n---\n\n# not a key\n\nMix.\n")).toEqual([]);
	});
});
