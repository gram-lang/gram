import { describe, expect, it } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import { analyze } from "../src/index";
import type { IngredientData } from "../src/types";

const database: Record<string, IngredientData> = {
	flour: { name: "Flour", physical: { density: 0.53 } },
	butter: { name: "Butter", physical: { density: 0.91 } },
};

const SOURCE = `## Dough

Mix @flour{2 cups} and @butter{50%@&flour}.

## Finish

Add @flour{1 cup}.
`;

const strip = <T>(value: T, keys: string[]): T =>
	JSON.parse(
		JSON.stringify(value, (k, v) => (keys.includes(k) ? undefined : v)),
	);

describe("usageId in the analyzer", () => {
	it("keeps usageIds next to _usageIds on the aggregated shopping list", () => {
		const { result } = analyze(compile(getAST(SOURCE)), database);
		const flour = result.shopping_list.find((e) => e.id === "flour") as {
			usageIds?: string[];
			_usageIds?: string[];
		};
		expect(flour.usageIds).toHaveLength(2);
		expect(flour.usageIds).toEqual(flour._usageIds!);
	});

	it("analyzes JSON written before 1.7 (only _usageId / _usageIds) the same way", () => {
		const compiled = compile(getAST(SOURCE));
		const legacy = strip(compiled, ["usageId", "usageIds"]);
		const { result: fromNew } = analyze(compiled, database);
		const { result: fromLegacy } = analyze(legacy, database);
		expect(strip(fromLegacy, ["usageId", "usageIds"])).toEqual(
			strip(fromNew, ["usageId", "usageIds"]),
		);
	});
});
