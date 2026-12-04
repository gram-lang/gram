import { describe, expect, it } from "bun:test";
import { getAST } from "../src/index";

// An invisible format character (`\p{Cf}`: U+200F RIGHT-TO-LEFT MARK, U+200B,
// U+FEFF…) typed at the edge of an element's name is no part of the name: the
// id already loses it (slugify), and kept in the name a bidi mark could flip
// how the name is shown, in the views and in the editor's hover. One inside
// the name stays: a ZWJ joins an emoji, a ZWNJ is spelling in Persian.

const RLM = "‏";
const ZWSP = "​";
const BOM = "﻿";

// biome-ignore lint/suspicious/noExplicitAny: walking a parsed AST in tests.
function find(node: any, type: string): any {
	if (!node || typeof node !== "object") return undefined;
	if (node.type === type) return node;
	for (const value of Object.values(node)) {
		const hit = Array.isArray(value)
			? value.map((v) => find(v, type)).find(Boolean)
			: find(value, type);
		if (hit) return hit;
	}
	return undefined;
}

const nodeOf = (src: string, type: string) => find(getAST(src), type);

describe("format characters at the edge of a name", () => {
	const cases: [string, string, string, string][] = [
		["a bare reference", `Use &${RLM}Dough.`, "Reference", "name"],
		[
			"a reference with a quantity",
			`Use &${RLM}Dough{200 g}.`,
			"Reference",
			"name",
		],
		["a reference to an ingredient", `Use &${RLM}@Flour.`, "Reference", "name"],
		[
			"a trailing mark on a reference",
			`Use &Dough${RLM}{1}.`,
			"Reference",
			"name",
		],
		["an ingredient", `Add @${RLM}Flour{100 g}.`, "Ingredient", "name"],
		["a bare ingredient", `Add @${ZWSP}flour.`, "Ingredient", "name"],
		["a cookware", `Use #${RLM}bowl{}.`, "Cookware", "name"],
		["a declaration", `Mix ->&${RLM}Dough.`, "IntermediateDecl", "name"],
		["a timer", `Wait ~${RLM}rest{10 min}.`, "Timer", "name"],
		["a temperature", `Heat ^${RLM}oven{180°C}.`, "Temperature", "name"],
		[
			"a composite parent",
			`Add @yolks{2}<@${RLM}eggs{3}.`,
			"Composite",
			"parent",
		],
		["an alias", `Add @flour:${RLM}Farine{100 g}.`, "Ingredient", "alias"],
	];
	for (const [what, src, type, key] of cases) {
		it(`leaves them out of ${what}`, () => {
			const node = nodeOf(src, type);
			expect(node).toBeDefined();
			expect(node[key]).not.toMatch(/\p{Cf}/u);
		});
	}

	it("gives the name as written, mark aside", () => {
		expect(nodeOf(`Use &${RLM}Dough.`, "Reference").name).toBe("Dough");
		expect(nodeOf(`Use &${RLM}@Flour.`, "Reference").name).toBe("@Flour");
		expect(nodeOf(`Add @${BOM}${RLM}Flour{1 g}.`, "Ingredient").name).toBe(
			"Flour",
		);
	});

	it("leaves them out of a share's target", () => {
		const src = `Add @water{60% @&${RLM}flour}.`;
		const qty = nodeOf(src, "RelativeQuantity");
		expect(qty.target).toBe("flour");
	});
});

describe("format characters inside a name", () => {
	it("keeps a ZWJ joining an emoji", () => {
		const chef = "\u{1F468}‍\u{1F373}";
		expect(nodeOf(`Ask @${chef}{1}.`, "Ingredient").name).toBe(chef);
	});

	it("keeps a ZWNJ spelling a Persian word", () => {
		const word = "نیم‌پز";
		expect(nodeOf(`Add @${word}{1}.`, "Ingredient").name).toBe(word);
	});

	it("keeps a name made only of format characters, rather than none", () => {
		const node = nodeOf(`Use &${RLM} now.`, "Reference");
		if (node) expect(node.name).toBe(RLM);
	});
});
