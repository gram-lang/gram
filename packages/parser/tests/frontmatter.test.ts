import { describe, expect, it } from "bun:test";
import { ASTNodeType, getAST } from "../src/index";

// A `---` block is always the frontmatter (#383, #400, #453): a line that is
// not a flat `key: value` is left out of `meta` and recorded with its
// position, and the keys around it are still read.

const unread = (source: string) =>
	(getAST(source).unreadFrontmatter ?? []).map((u) => [
		u.kind,
		source.slice(u.loc.start, u.loc.end),
	]);

describe("unread frontmatter lines (#383)", () => {
	it("reads the keys around a dotted key, and records the dotted key", () => {
		const source =
			"---\ntitle: T\npublication.canonical: '/x/'\n---\nMix @a{1 g}.\n";
		const ast = getAST(source);
		expect(ast.meta).toEqual({ title: "T" });
		expect(unread(source)).toEqual([
			["dotted-key", "publication.canonical: '/x/'"],
		]);
		expect(ast.children.map((c) => c.type)).toEqual([ASTNodeType.Step]);
	});

	it("no longer flattens an indented key into the top level", () => {
		const source =
			"---\ntitle: T\npublication:\n  canonical: '/x/'\n  other: y\n---\nMix.\n";
		const ast = getAST(source);
		expect(ast.meta).toEqual({ title: "T", publication: "" });
		// One entry for the two consecutive indented lines.
		expect(unread(source)).toEqual([
			["indented", "  canonical: '/x/'\n  other: y"],
		]);
	});

	it("records a '#' line and a plain text line", () => {
		const source = "---\n# Basic info\ntitle: P\nnot a key\n---\n\nMix.\n";
		expect(getAST(source).meta).toEqual({ title: "P" });
		expect(unread(source)).toEqual([
			["comment", "# Basic info"],
			["not-key-value", "not a key"],
		]);
	});

	it("starts a new entry after a blank line or a line of another kind", () => {
		const source = "---\n# a\n\n# b\n  x\n# c\ntitle: T\n---\n";
		expect(unread(source)).toEqual([
			["comment", "# a"],
			["comment", "# b"],
			["indented", "  x"],
			["comment", "# c"],
		]);
	});

	it("keeps a block list's key and records its items (#453)", () => {
		const source =
			"---\ntitle: Probe\nindex:\n  - flavour: sweet\n    section: FRUITS\n---\n";
		expect(getAST(source).meta).toEqual({ title: "Probe", index: "" });
		expect(unread(source)).toEqual([
			["indented", "  - flavour: sweet\n    section: FRUITS"],
		]);
	});

	it("leaves the locations out of the line breaks of a CRLF file", () => {
		const source = "---\r\ntitle: T\r\n# note\r\n---\r\n\r\nMix.\r\n";
		expect(unread(source)).toEqual([["comment", "# note"]]);
	});

	it("has no unreadFrontmatter field when every line is read", () => {
		const ast = getAST("---\ntitle: T\n\nportions: 4\n---\n\nMix.\n");
		expect(ast.meta).toEqual({ title: "T", portions: "4" });
		expect("unreadFrontmatter" in ast).toBe(false);
	});

	it("still reads a key followed by blanks before its colon", () => {
		expect(getAST("---\ntitle : T\n---\n").meta).toEqual({ title: "T" });
	});
});

describe("nested values (#453)", () => {
	it("keeps a flow list of mappings whole instead of cutting it at its commas", () => {
		const source =
			"---\ntitle: M\nindex: [{ flavour: 'sweet', section: 'B (x, y)' }]\n---\n";
		expect(getAST(source).meta.index).toBe(
			"[{ flavour: 'sweet', section: 'B (x, y)' }]",
		);
		expect(unread(source)).toEqual([
			["nested-value", "[{ flavour: 'sweet', section: 'B (x, y)' }]"],
		]);
	});

	it("records a flow mapping and a nested list", () => {
		const source = "---\na: { b: 1 }\nc: [[1, 2], 3]\n---\n";
		expect(getAST(source).meta).toEqual({ a: "{ b: 1 }", c: "[[1, 2], 3]" });
		expect(unread(source).map(([kind]) => kind)).toEqual([
			"nested-value",
			"nested-value",
		]);
	});

	it("still splits a flat list, a quoted brace included", () => {
		const source = "---\ntags: [a, '{b}', c]\n---\n";
		expect(getAST(source).meta.tags).toEqual(["a", "{b}", "c"]);
		expect(unread(source)).toEqual([]);
	});
});

describe("what may come before the frontmatter (#400)", () => {
	it("reads a frontmatter after a blank line", () => {
		const ast = getAST("\n---\ntitle: Pancakes\n---\n\nMix.\n");
		expect(ast.meta).toEqual({ title: "Pancakes" });
		expect(ast.children.map((c) => c.type)).toEqual([ASTNodeType.Step]);
	});

	it("reads a frontmatter after a comment, kept first among the children", () => {
		const source =
			"// Family recipe\n\n---\ntitle: Pancakes\nportions: 4\n---\n\nMix.\n";
		const ast = getAST(source);
		expect(ast.meta).toEqual({ title: "Pancakes", portions: "4" });
		expect(ast.children.map((c) => c.type)).toEqual([
			ASTNodeType.Comment,
			ASTNodeType.Step,
		]);
		const comment = ast.children[0] as {
			value: string;
			loc?: { start: number; end: number };
		};
		expect(comment.value).toBe("Family recipe");
		expect(
			comment.loc && source.slice(comment.loc.start, comment.loc.end),
		).toBe("// Family recipe");
	});

	it("puts a leading comment before the first section", () => {
		const ast = getAST("// note\n---\ntitle: T\n---\n\n## Prep\n\nMix.\n");
		expect(ast.children.map((c) => c.type)).toEqual([
			ASTNodeType.Comment,
			ASTNodeType.Section,
		]);
	});

	it("reads a frontmatter after a byte order mark and a blank line", () => {
		expect(getAST("\uFEFF\n---\ntitle: T\n---\n").meta).toEqual({ title: "T" });
	});

	it("keeps @use right after a frontmatter opened by a comment", () => {
		const ast = getAST(
			'// c\n---\ntitle: T\n---\n@use "./dough.gram" as &dough\n\nMix &dough.\n',
		);
		expect(ast.meta).toEqual({ title: "T" });
		expect(ast.imports).toHaveLength(1);
	});

	it("does not take a block comment before the block as a lead", () => {
		const ast = getAST("/* c */\n---\ntitle: T\n---\n\nMix.\n");
		expect(ast.meta).toEqual({});
	});
});

describe("blocks that stay content", () => {
	it("leaves a block with no closing '---' as text (the block being typed)", () => {
		const ast = getAST("---\ntitle: unclosed\n\nMix.\n");
		expect(ast.meta).toEqual({});
		expect("unreadFrontmatter" in ast).toBe(false);
		expect(ast.children).toHaveLength(2);
	});

	it("leaves a comment with no frontmatter after it as content", () => {
		const ast = getAST("// c\n\nMix.\n");
		expect(ast.children.map((c) => c.type)).toEqual([
			ASTNodeType.Comment,
			ASTNodeType.Step,
		]);
	});
});
