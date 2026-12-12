import { describe, expect, it } from "bun:test";
import grammar from "../syntaxes/gram.tmLanguage.json";

// The same small stand-in for a TextMate tokenizer as textmate-quantity.test.ts:
// at each position the earliest match wins, then the first rule in order.
// Includes are resolved; a rule with captures gives one token per group.
type Pattern = {
	include?: string;
	match?: string;
	name?: string;
	captures?: Record<string, { name: string }>;
};
const repository = grammar.repository as Record<
	string,
	Pattern & { patterns?: Pattern[] }
>;
const rules = (repository["temperature-content"]?.patterns ?? [])
	.map((p) => (p.include ? repository[p.include.slice(1)] : p) as Pattern)
	.filter((p) => Boolean(p.match && (p.name || p.captures)))
	.map((p) => ({
		regex: new RegExp(p.match as string, "gu"),
		scope: p.name,
		captures: p.captures,
	}));

const short = (scope: string) => scope.split(".").slice(0, 2).join(".");

function scopes(content: string): [string, string][] {
	const out: [string, string][] = [];
	let pos = 0;
	while (pos < content.length) {
		let best:
			| { index: number; m: RegExpExecArray; rule: (typeof rules)[number] }
			| undefined;
		for (const rule of rules) {
			rule.regex.lastIndex = pos;
			const m = rule.regex.exec(content);
			if (m?.[0] && (!best || m.index < best.index))
				best = { index: m.index, m, rule };
		}
		if (!best) break;
		const { m, rule } = best;
		if (rule.captures) {
			for (const [group, { name }] of Object.entries(rule.captures)) {
				const text = m[Number(group)]?.trim();
				if (text) out.push([text, short(name)]);
			}
		} else {
			const text = m[0].trim();
			if (text && rule.scope) out.push([text, short(rule.scope)]);
		}
		pos = best.index + m[0].length;
	}
	return out;
}

const NUM = "constant.numeric";
const UNIT = "keyword.other";
const OP = "keyword.operator";
const BAD = "invalid.illegal";
const WORDS = "string.unquoted";

describe("TextMate: inside a temperature's braces", () => {
	it("keeps a temperature as a number and a unit", () => {
		expect(scopes("180°C")).toEqual([
			["180", NUM],
			["°C", UNIT],
		]);
		expect(scopes("200K")).toEqual([
			["200", NUM],
			["K", BAD],
		]);
	});

	it("gives the dash of a range its own scope, never a unit's", () => {
		for (const range of ["350-375°F", "350 - 375°F"])
			expect(scopes(range)).toEqual([
				["350", NUM],
				["-", OP],
				["375", NUM],
				["°F", UNIT],
			]);
	});

	// 1.7: a minus sign glued to the number.
	it("keeps a glued minus sign with its number", () => {
		expect(scopes("-18°C")).toEqual([
			["-18", NUM],
			["°C", UNIT],
		]);
		expect(scopes("−18°C")).toEqual([
			["−18", NUM],
			["°C", UNIT],
		]);
		expect(scopes("-18K")).toEqual([
			["-18", NUM],
			["K", BAD],
		]);
		for (const range of ["-20--18°C", "-20 - -18°C"])
			expect(scopes(range)).toEqual([
				["-20", NUM],
				["-", OP],
				["-18", NUM],
				["°C", UNIT],
			]);
	});

	it("keeps words as words", () => {
		expect(scopes("high heat")).toEqual([["high heat", WORDS]]);
		expect(scopes("medium-high")).toEqual([["medium-high", WORDS]]);
	});
});
