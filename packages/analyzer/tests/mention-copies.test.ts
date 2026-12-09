import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAST } from "@gram-lang/parser";
import { compile, mentionCopies, type Usage } from "@gram-lang/kitchen";
import { analyze } from "../src/index";
import type { AnalyzedCompilationResult, IngredientData } from "../src/types";

// After `analyze`, every copy of a mention (its step token) carries exactly
// what its section entry carries: no list of fields to keep in step, and no
// field that depends on where a copy sits.

const database: Record<string, IngredientData> = {
	flour: { name: "Flour", physical: { density: 0.53 } },
	water: { name: "Water", physical: { density: 1 } },
	milk: { name: "Milk", physical: { density: 1.03 } },
	egg: { name: "Egg", physical: { unitWeight: 50 } },
	butter: { name: "Butter", physical: { density: 0.91, yield: 0.95 } },
};

function expectCopiesMatch(result: AnalyzedCompilationResult, label: string) {
	for (const section of result.sections) {
		for (const mention of mentionCopies(section)) {
			const [first, ...rest] = mention.copies;
			for (const copy of rest) {
				expect(copy, `${label}: ${mention.usageId}`).toEqual(first as Usage);
				expect(
					JSON.stringify(copy),
					`${label}: ${mention.usageId} (field order)`,
				).toBe(JSON.stringify(first));
			}
		}
	}
}

const repo = join(import.meta.dir, "../../..");
const corpus = readdirSync(join(repo, "conformance/cases"))
	.map((c) => join(repo, "conformance/cases", c, "input.gram"))
	.flatMap((path) => {
		try {
			const source = readFileSync(path, "utf8");
			if (source.includes("@use")) return [];
			getAST(source);
			return [{ name: path.slice(repo.length + 1), source }];
		} catch {
			return [];
		}
	});

describe("every copy of a mention matches its section entry after analyze", () => {
	it("covers a corpus", () => {
		expect(corpus.length).toBeGreaterThan(50);
	});

	for (const { name, source } of corpus) {
		it(name, () => {
			const compiled = compile(getAST(source));
			expectCopiesMatch(analyze(compiled, {}).result, `no database ${name}`);
			expectCopiesMatch(analyze(compiled, database).result, `database ${name}`);
			expectCopiesMatch(
				analyze(compiled, database, { bakersReference: "flour" }).result,
				`bakers ${name}`,
			);
		});
	}

	it("gives a reference's step token its baker's percentage", () => {
		const source =
			"## Dough ->&dough\n\nMix @*flour{500g} and @water{300g}.\n\n## Final\n\nUse &dough{200g}.\n";
		const { result } = analyze(compile(getAST(source)), database);
		const [token] = mentionCopies(result.sections[1]!)[0]!.copies.slice(1);
		expect(token?.bakersPercentage).toBe(40);
	});
});
