import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAST } from "@gram-lang/parser";
import { alignCopies, type MentionCopies, mentionCopies } from "../src/copies";
import { compile } from "../src/core";
import { applyScale } from "../src/scale";
import type { CompilationResult, ProcessedSection, Usage } from "../src/types";

function sectionOf(source: string, index = 0): ProcessedSection {
	const section = compile(getAST(source)).sections[index];
	if (!section) throw new Error("no section");
	return section;
}

const where = (section: ProcessedSection, copy: Usage) =>
	section.ingredients.includes(copy) || section.cookware.includes(copy)
		? "list"
		: "step";

describe("mentionCopies", () => {
	it("pairs each mention of a section with its copy in the steps", () => {
		const section = sectionOf("## Dough\n\nMix @flour{200g} in a #bowl.\n");
		const mentions = mentionCopies(section);

		expect(mentions.map((m) => m.copies[0]?.id)).toEqual(["flour", "bowl"]);
		for (const mention of mentions) {
			expect(mention.copies).toHaveLength(2);
			expect(mention.copies.map((c) => where(section, c))).toEqual([
				"list",
				"step",
			]);
			for (const copy of mention.copies)
				expect(copy.usageId).toBe(mention.usageId);
		}
	});

	it("pairs a reference and the options of an alternative, not the group", () => {
		const section = sectionOf(
			"## Dough ->&dough\n\nMix @flour{200g}.\n\n## Final\n\nUse &dough{100g} with @butter{20g}|@oil{15ml}.\n",
			1,
		);
		const ids = mentionCopies(section).map((m) => [
			m.copies[0]?.id,
			m.copies.length,
		]);
		expect(ids).toEqual([
			["dough", 2],
			["butter", 2],
			["oil", 2],
		]);
	});

	it("tells an ingredient from cookware sharing its id", () => {
		const section = sectionOf("## Cook\n\nMelt @pan{1} in the #pan.\n");
		const mentions = mentionCopies(section);
		expect(mentions).toHaveLength(2);
		expect(section.ingredients[0]).toBe(mentions[0]?.copies[0] as Usage);
		expect(section.cookware[0]).toBe(mentions[1]?.copies[0] as Usage);
	});

	it("lists last a mention written only in the steps", () => {
		const section = sectionOf(
			"## Base ->&base\n\nMix @flour{200g}.\n\n## Final\n\nAdd @salt{2g} and the @&flour.\n",
			1,
		);
		const mentions = mentionCopies(section);
		expect(mentions.map((m) => [m.copies[0]?.id, m.copies.length])).toEqual([
			["salt", 2],
			["flour", 1],
		]);
		expect(where(section, mentions[1]?.copies[0] as Usage)).toBe("step");
	});

	it("never lists the same object twice", () => {
		const shared: Usage = { id: "flour", usageId: "u1" };
		const section: ProcessedSection = {
			title: null,
			ingredients: [shared],
			cookware: [],
			steps: [
				{
					type: "step",
					content: ["Mix ", shared],
				} as ProcessedSection["steps"][number],
			],
		};
		expect(mentionCopies(section)).toEqual([
			{ usageId: "u1", copies: [shared] },
		]);
	});

	it("pairs by the deprecated _usageId in JSON written before 1.7.0", () => {
		const listed: Usage = { id: "flour", _usageId: "u1" };
		const inline: Usage = { id: "flour", _usageId: "u1" };
		const section: ProcessedSection = {
			title: null,
			ingredients: [listed],
			cookware: [],
			steps: [
				{
					type: "step",
					content: [inline],
				} as ProcessedSection["steps"][number],
			],
		};
		expect(mentionCopies(section)[0]?.copies).toEqual([listed, inline]);
		expect(mentionCopies(section)[0]?.copies[1]).toBe(inline);
	});
});

describe("alignCopies", () => {
	it("makes every copy equal to the first, fields and order included", () => {
		const first: Usage = {
			id: "flour",
			usageId: "u1",
			qty: { type: "single", value: 200 },
			unit: "g",
		};
		const second = { usageId: "u1", id: "flour", stale: true } as Usage;
		const mention: MentionCopies = { usageId: "u1", copies: [first, second] };

		alignCopies(mention);

		expect(second).toEqual(first);
		expect(Object.keys(second)).toEqual(Object.keys(first));
		expect(JSON.stringify(second)).toBe(JSON.stringify(first));
	});

	it("shares no nested object between copies", () => {
		const first: Usage = {
			id: "flour",
			usageId: "u1",
			qty: { type: "single", value: 200 },
			modifiers: ["*"],
		};
		const second: Usage = { id: "flour", usageId: "u1" };
		alignCopies({ usageId: "u1", copies: [first, second] });

		expect(second.qty).not.toBe(first.qty);
		expect(second.modifiers).not.toBe(first.modifiers);
	});

	it("leaves a mention with one copy as it is", () => {
		const only: Usage = { id: "flour", usageId: "u1" };
		alignCopies({ usageId: "u1", copies: [only] });
		expect(only).toEqual({ id: "flour", usageId: "u1" });
	});
});

// Every copy of a mention matches its section entry. No field depends on
// where a copy sits: the list of exceptions is empty.
export function expectCopiesMatch(result: CompilationResult, label: string) {
	for (const section of result.sections) {
		for (const mention of mentionCopies(section)) {
			const [first, ...rest] = mention.copies;
			const listed = mention.copies.filter(
				(c) => section.ingredients.includes(c) || section.cookware.includes(c),
			);
			expect(listed.length, `${label}: ${mention.usageId}`).toBeLessThanOrEqual(
				1,
			);
			for (const copy of rest)
				expect(copy, `${label}: ${mention.usageId}`).toEqual(first as Usage);
		}
	}
	const sectionCookware = new Map(
		result.sections.flatMap((s) =>
			s.cookware.map((c) => [c.usageId, c] as const),
		),
	);
	for (const cw of result.cookware ?? [])
		expect(cw, `${label}: cookware ${cw.usageId}`).toEqual(
			sectionCookware.get(cw.usageId) as Usage,
		);
}

const repo = join(import.meta.dir, "../../..");
const corpus = [
	...readdirSync(join(repo, "conformance/cases")).map((c) =>
		join(repo, "conformance/cases", c, "input.gram"),
	),
	...readdirSync(join(import.meta.dir, "fixtures/valid")).map((f) =>
		join(import.meta.dir, "fixtures/valid", f),
	),
]
	.map((path) => {
		try {
			return { path, source: readFileSync(path, "utf8") };
		} catch {
			return null;
		}
	})
	// Without modules (`@use` needs a host) and without the cases that do
	// not parse (`err-*`).
	.filter((f) => {
		if (f === null || f.source.includes("@use")) return false;
		try {
			getAST(f.source);
			return true;
		} catch {
			return false;
		}
	});

describe("every copy of a mention matches its section entry", () => {
	it("covers a corpus", () => {
		expect(corpus.length).toBeGreaterThan(50);
	});

	for (const file of corpus) {
		if (!file) continue;
		const name = file.path.slice(repo.length + 1);
		it(name, () => {
			const result = compile(getAST(file.source));
			expectCopiesMatch(result, `compile ${name}`);
			expectCopiesMatch(applyScale(result, 2.5), `applyScale ${name}`);
		});
	}
});
