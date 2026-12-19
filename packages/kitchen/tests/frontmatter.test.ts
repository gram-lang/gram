import { describe, expect, it } from "bun:test";
import { getDictionary } from "@gram-lang/i18n";
import { getAST } from "@gram-lang/parser";
import {
	canonicalFrontmatterKeys,
	FRONTMATTER_KEYS,
	frontmatterKey,
} from "../src/frontmatter";
import { compile } from "../src/index";
import { WarningCode, warningSeverity } from "../src/warnings";

const deprecatedWarnings = (frontmatter: string) =>
	compile(
		getAST(`---\n${frontmatter}\n---\n\n[Mix] @flour{200g}.\n`),
	).warnings.filter((w) => w.code === WarningCode.DEPRECATED_FRONTMATTER_KEY);

describe("FRONTMATTER_KEYS", () => {
	it("lists each key once", () => {
		const keys = FRONTMATTER_KEYS.map((def) => def.key);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it("points every deprecated key to a canonical one", () => {
		for (const def of FRONTMATTER_KEYS) {
			if (!def.deprecated) continue;
			const target = frontmatterKey(def.deprecated.replacement);
			expect(target, def.key).toBeDefined();
			expect(target?.deprecated, def.key).toBeUndefined();
		}
	});

	it("deprecates exactly servings, yield and yields", () => {
		expect(
			FRONTMATTER_KEYS.filter((def) => def.deprecated).map((def) => [
				def.key,
				def.deprecated?.replacement,
			]),
		).toEqual([
			["servings", "portions"],
			["yield", "makes"],
			["yields", "makes"],
		]);
		expect(canonicalFrontmatterKeys().map((def) => def.key)).not.toContain(
			"servings",
		);
	});

	it("gives every key and value kind its words in en and fr", () => {
		for (const lang of ["en", "fr"]) {
			const t = getDictionary(lang).frontmatter;
			for (const def of FRONTMATTER_KEYS) {
				expect(t.keys[def.key], `${lang} ${def.key}`).toBeString();
				expect(t.values[def.value], `${lang} ${def.value}`).toBeString();
			}
		}
	});

	it("writes each example as a line of its own key", () => {
		for (const def of FRONTMATTER_KEYS) {
			expect(def.example.startsWith(`${def.key}: `), def.key).toBeTrue();
			const meta = getAST(`---\n${def.example}\n---\n\nStep.\n`).meta;
			expect(meta[def.key], def.key).toBeDefined();
		}
	});
});

describe("DEPRECATED_FRONTMATTER_KEY", () => {
	it("warns on each deprecated key, with the key to write instead", () => {
		const warnings = deprecatedWarnings(
			"title: T\nservings: 4\nyield: 1 cake\nyields: 2 cakes",
		);
		expect(warnings.map((w) => w.data)).toEqual([
			{ key: "servings", suggestion: "portions" },
			{ key: "yield", suggestion: "makes" },
			{ key: "yields", suggestion: "makes" },
		]);
		expect(warnings[0]?.message).toBe(
			'Frontmatter key "servings" is deprecated and will be removed in 2.0.0: write "portions" instead.',
		);
		// No position: the AST does not keep where a frontmatter key was written.
		expect(warnings.every((w) => w.loc === undefined)).toBeTrue();
	});

	it("still warns when the canonical key is written too, which wins", () => {
		const source =
			"---\nportions: 2\nservings: 4\n---\n\n[Mix] @flour{200g}.\n";
		const compiled = compile(getAST(source));
		expect(
			compiled.warnings.filter(
				(w) => w.code === WarningCode.DEPRECATED_FRONTMATTER_KEY,
			),
		).toHaveLength(1);
		expect(compiled.meta.portions).toBe("2");
		expect(compiled.meta.servings).toBe("4");
	});

	it("says nothing about canonical or custom keys", () => {
		expect(
			deprecatedWarnings(
				"title: T\nportions: 4\nmakes: 1 cake\nlanguage: fr\ndifficulty: easy",
			),
		).toEqual([]);
	});

	it("is a warning, so --strict fails on it", () => {
		expect(warningSeverity[WarningCode.DEPRECATED_FRONTMATTER_KEY]).toBe(
			"warning",
		);
	});
});

describe("INVALID_FRONTMATTER_VALUE", () => {
	const invalid = (frontmatter: string) =>
		compile(
			getAST(`---\n${frontmatter}\n---\n\n[Mix] @flour{200g}.\n`),
		).warnings.filter((w) => w.code === WarningCode.INVALID_FRONTMATTER_VALUE);

	it("warns on a known key Gram cannot read, with the key only in data", () => {
		const warnings = invalid(
			"portions: quatre\ntitle: [A, B]\ndensities: [flour:0.55, milk]",
		);
		expect(warnings.map((w) => w.data)).toEqual([
			{ key: "portions" },
			{ key: "title" },
			{ key: "densities" },
		]);
		expect(warnings[0]?.message).toBe(
			'Frontmatter key "portions" is not read: "quatre" is not a number such as 4, or a range written with "-" such as 6-7.',
		);
		expect(warnings[1]?.message).toContain('"[A, B]" is not a single value');
		// No position: the AST does not keep where a frontmatter key was written.
		expect(warnings.every((w) => w.loc === undefined)).toBeTrue();
	});

	it("reads portions strictly: a range is written with -, not in words", () => {
		expect(invalid("portions: 6 à 7").map((w) => w.data)).toEqual([
			{ key: "portions" },
		]);
		expect(invalid("portions: 4 parts")).toHaveLength(1);
		expect(invalid("portions: 0")).toHaveLength(1);
		expect(invalid("portions: 7-6")).toHaveLength(1);
		expect(invalid("portions: 6-7")).toEqual([]);
		expect(invalid("portions: 4,5")).toEqual([]);
	});

	it("by design: format 1 keeps the value as written and still reads a leading number", () => {
		// The warning tells the author; it changes nothing format 1 computes.
		const compiled = compile(
			getAST("---\nportions: 4 parts\n---\n\n[Mix] @flour{200g}.\n"),
		);
		expect(compiled.meta.portions).toBe("4 parts");
	});

	it("says nothing about readable, list, custom or deprecated keys", () => {
		expect(
			invalid(
				"title: T\nportions: 4\ntags: dessert\nauthor: [A, B]\ndensities: [flour:0.55]\ndifficulty: [a, b]\nservings: deux",
			),
		).toEqual([]);
	});

	it("is a warning, so --strict fails on it", () => {
		expect(warningSeverity[WarningCode.INVALID_FRONTMATTER_VALUE]).toBe(
			"warning",
		);
	});
});

describe("UNREAD_FRONTMATTER_LINE (#383, #400, #453)", () => {
	const unread = (source: string) =>
		compile(getAST(source)).warnings.filter(
			(w) => w.code === WarningCode.UNREAD_FRONTMATTER_LINE,
		);

	it("warns on each part of the frontmatter left out, where it is written", () => {
		const source =
			"---\ntitle: T\npublication.canonical: '/x/'\npublication:\n  canonical: '/x/'\n# note\nnot a key\nindex: [{ a: 1, b: 2 }]\n---\n\n[Mix] @flour{200g}.\n";
		const warnings = unread(source);
		expect(
			warnings.map((w) => [w.data, source.slice(w.loc!.start, w.loc!.end)]),
		).toEqual([
			[{ kind: "dotted-key" }, "publication.canonical: '/x/'"],
			[{ kind: "indented" }, "  canonical: '/x/'"],
			[{ kind: "comment" }, "# note"],
			[{ kind: "not-key-value" }, "not a key"],
			[{ kind: "nested-value" }, "[{ a: 1, b: 2 }]"],
		]);
		expect(warnings[0]?.message).toBe(
			'This part of the frontmatter is not read: a dotted key is not read, the frontmatter is flat (write e.g. "canonical: /x/").',
		);
	});

	it("keeps the title, so MISSING_TITLE-like checks see it", () => {
		const result = compile(
			getAST("---\ntitle: T\n# note\n---\n\n[Mix] @flour{200g}.\n"),
		);
		expect(result.meta).toEqual({ title: "T" });
	});

	it("says nothing for a frontmatter read whole", () => {
		expect(unread("---\ntitle: T\ntags: [a, b]\n---\n\nMix.\n")).toEqual([]);
	});

	it("is a warning, so --strict fails on it", () => {
		expect(warningSeverity[WarningCode.UNREAD_FRONTMATTER_LINE]).toBe(
			"warning",
		);
	});
});
