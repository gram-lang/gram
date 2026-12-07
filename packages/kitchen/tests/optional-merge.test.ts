import { describe, expect, it } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "../src/index";
import { aggregateSectionIngredients } from "../src/section";
import type { ShoppingListItem } from "../src/shopping";
import type { Usage } from "../src/types";

// An entry that merges several mentions of one ingredient is optional only
// when every mention is (#401, #439): one required mention makes it needed.
function usage(overrides: Partial<Usage>): Usage {
	return { id: "parsley", ...overrides } as Usage;
}

function shoppingEntry(body: string, id: string): ShoppingListItem {
	const source = `---\ntitle: 'T'\n---\n\n${body}\n`;
	const list = compile(getAST(source)).shopping_list as ShoppingListItem[];
	const entry = list.find((i) => i.id === id);
	if (!entry) throw new Error(`no shopping entry for ${id}`);
	return entry;
}

describe("section ingredients: the optional mark (#401)", () => {
	it("keeps the mark of an optional mention, measured or not", () => {
		const entries = aggregateSectionIngredients([
			usage({ qty: 5, unit: "g", modifiers: ["optional"] }),
			usage({ id: "croutons", modifiers: ["optional"] }),
			usage({ id: "lettuce", qty: 1 }),
		]);
		expect(entries.map((e) => e.modifiers)).toEqual([
			["optional"],
			["optional"],
			undefined,
		]);
	});

	it("stays optional when every merged mention is optional", () => {
		const [measured, unmeasured] = aggregateSectionIngredients([
			usage({ qty: 5, unit: "g", modifiers: ["optional"] }),
			usage({ id: "croutons", modifiers: ["optional"] }),
			usage({ qty: 3, unit: "g", modifiers: ["optional"] }),
			usage({ id: "croutons", modifiers: ["optional"] }),
		]);
		expect(measured!.modifiers).toEqual(["optional"]);
		expect(unmeasured!.modifiers).toEqual(["optional"]);
	});

	it("is not optional once one merged mention is required, in either order", () => {
		const entries = aggregateSectionIngredients([
			usage({ qty: 5, unit: "g", modifiers: ["optional"] }),
			usage({ qty: 3, unit: "g" }),
			usage({ id: "croutons" }),
			usage({ id: "croutons", modifiers: ["optional"] }),
		]);
		expect(entries).toHaveLength(2);
		expect(entries.map((e) => e.modifiers)).toEqual([undefined, undefined]);
	});

	it("keeps the other modifiers of the merged mentions", () => {
		const [entry] = aggregateSectionIngredients([
			usage({ qty: 5, unit: "g", modifiers: ["optional", "hidden"] }),
			usage({ qty: 3, unit: "g" }),
		]);
		expect(entry!.modifiers).toEqual(["hidden"]);
	});
});

describe("shopping list: the optional mark (#439)", () => {
	it("is not optional when one mention is required", () => {
		const sugar = shoppingEntry(
			"## One\n\n[A] @?sugar{10 g}.\n\n## Two\n\n[B] @sugar{20 g}.",
			"sugar",
		);
		expect(sugar).toMatchObject({ qty: 30, unit: "g" });
		expect(sugar.modifiers).toBeUndefined();
	});

	it("is optional when every mention is optional", () => {
		const sugar = shoppingEntry(
			"## One\n\n@?sugar{10 g}.\n\n## Two\n\n@?sugar{20 g}.",
			"sugar",
		);
		expect(sugar.modifiers).toEqual(["optional"]);
	});

	it("keeps the baker's percentage marker of one mention", () => {
		const flour = shoppingEntry(
			"## One\n\n@*flour{500 g}.\n\n## Two\n\n@flour{20 g}.",
			"flour",
		);
		expect(flour.modifiers).toEqual(["bakers_percentage"]);
	});
});
