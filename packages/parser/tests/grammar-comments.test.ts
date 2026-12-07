import { describe, expect, it } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as ohm from "ohm-js";
import { grammarContent } from "../src/grammar-content";
const { stripOhmComments } = require("../scripts/strip-ohm-comments.cjs");

// The grammar shipped in src/grammar-content.ts has its comments stripped
// (scripts/build-grammar.cjs), to weigh less in the playground bundle. These
// tests check that stripping them changes no rule.

const source = readFileSync(join(import.meta.dir, "../grammar.ohm"), "utf-8");
const casesDir = join(import.meta.dir, "../../../conformance/cases");

describe("stripOhmComments", () => {
	it("drops line and block comments, keeps quoted literals", () => {
		const input = [
			"G {",
			"  // a comment",
			'  a = "//" b  // trailing',
			'  b = "/*" (~"*/" any)* "*/" /* inline */ | "\\"//"',
			"}",
		].join("\n");
		expect(stripOhmComments(input)).toBe(
			["G {", 'a = "//" b', 'b = "/*" (~"*/" any)* "*/"   | "\\"//"', "}"].join(
				"\n",
			),
		);
	});

	it("is what src/grammar-content.ts holds (run `bun run build`)", () => {
		expect(grammarContent).toBe(stripOhmComments(source));
	});
});

describe("the stripped grammar", () => {
	const full = ohm.grammar(source);
	const stripped = ohm.grammar(grammarContent);

	it("has the same rules", () => {
		expect(Object.keys(stripped.rules)).toEqual(Object.keys(full.rules));
		for (const [name, rule] of Object.entries(full.rules)) {
			expect(String(stripped.rules[name].body)).toBe(String(rule.body));
		}
	});

	// The AST is a pure function of the parse tree, so the same tree on both
	// grammars means the same AST.
	const tree = (g: ohm.Grammar) => {
		const semantics = g.createSemantics().addOperation("tree", {
			_nonterminal(...children) {
				return [
					this.ctorName,
					this.source.startIdx,
					children.map((c) => c.tree()),
				];
			},
			_terminal() {
				return this.sourceString;
			},
			_iter(...children) {
				return children.map((c) => c.tree());
			},
		});
		return (input: string) => {
			const match = g.match(input);
			return match.succeeded() ? semantics(match).tree() : match.shortMessage;
		};
	};
	const treeFull = tree(full);
	const treeStripped = tree(stripped);

	const inputs = readdirSync(casesDir, { recursive: true, encoding: "utf-8" })
		.filter((file) => file.endsWith(".gram"))
		.sort();

	it("reads the conformance corpus", () => {
		expect(inputs.length).toBeGreaterThan(200);
	});

	it.each(inputs)("parses %s into the same tree", (file) => {
		const input = readFileSync(join(casesDir, file), "utf-8");
		expect(treeStripped(input)).toEqual(treeFull(input));
	});
});
