import { describe, it, expect } from "bun:test";
import { getAST } from "@gram-lang/parser";
import { compile } from "../src/index";
import { applyScale } from "../src/scale";
import type { ShoppingListItem } from "../src/shopping";
import { termsToBuy } from "../src/terms";

// Since 1.7.0 a shopping entry made of several terms keeps them in `parts`,
// added up unit by unit, next to its total (#440).
function compiled(body: string) {
	const source = `---\ntitle: 'T'\n---\n\n## Section\n\n${body}\n`;
	return compile(getAST(source));
}

function entriesOf(body: string, id: string): ShoppingListItem[] {
	return (compiled(body).shopping_list as ShoppingListItem[]).filter(
		(i) => i.id === id,
	);
}

describe("shopping list: the terms of an entry", () => {
	it("keeps the terms of one mention next to its total", () => {
		const [butter] = entriesOf("[Add] @butter{1 cup + 2 tbsp}.", "butter");
		expect(butter).toMatchObject({ qty: 18, unit: "tbsp" });
		expect(butter?.parts).toEqual([
			{ qty: 1, unit: "cup" },
			{ qty: 2, unit: "tbsp" },
		]);
	});

	it("adds up several mentions unit by unit", () => {
		const [butter] = entriesOf(
			"[Add] @butter{1 cup + 2 tbsp}.\n\n[Add] @butter{1 tbsp}.",
			"butter",
		);
		expect(butter).toMatchObject({ qty: 19, unit: "tbsp" });
		expect(butter?.parts).toEqual([
			{ qty: 1, unit: "cup" },
			{ qty: 3, unit: "tbsp" },
		]);
	});

	it("keeps a subtracted term", () => {
		const [sugar] = entriesOf("[Add] @sugar{1 cup - 4 tbsp}.", "sugar");
		expect(sugar).toMatchObject({ qty: 12, unit: "tbsp" });
		expect(sugar?.parts).toEqual([
			{ qty: 1, unit: "cup" },
			{ qty: 4, unit: "tbsp", minus: true },
		]);
	});

	it("keeps a range term", () => {
		const [sugar] = entriesOf("[Add] @sugar{3/4 cup + 1-2 tbsp}.", "sugar");
		expect(sugar?.range).toEqual({ min: 13, max: 14 });
		expect(sugar?.parts?.[1]).toMatchObject({
			qty: { type: "range", range: { min: 1, max: 2 } },
			unit: "tbsp",
		});
	});

	it("adds nothing to an entry of one term", () => {
		for (const body of [
			"[Add] @flour{200 g}.",
			"[Add] @flour{1 cup}.\n\n[Add] @flour{2 cups}.",
			"[Add] @flour{1 kg}.\n\n[Add] @flour{1 kg}.",
		]) {
			const [flour] = entriesOf(body, "flour");
			expect(flour?.parts).toBeUndefined();
		}
	});

	it("gives each ladder of a sum its own entry, with no parts", () => {
		const flour = entriesOf("[Add] @flour{1 cup + 20 g}.", "flour");
		expect(flour).toHaveLength(2);
		for (const entry of flour) expect(entry.parts).toBeUndefined();
	});

	it("scales its parts along with its total", () => {
		const recipe = compiled("[Add] @butter{1 cup + 2 tbsp}.");
		const scaled = applyScale(recipe, 2);
		const butter = (scaled.shopping_list as ShoppingListItem[]).find(
			(i) => i.id === "butter",
		);
		expect(butter).toMatchObject({ qty: 36, unit: "tbsp" });
		expect(butter?.parts).toEqual([
			{ qty: 2, unit: "cup" },
			{ qty: 4, unit: "tbsp" },
		]);
	});

	it("scales by any factor the same way as a compile with that factor", () => {
		const body =
			"[Add] @butter{1 cup + 2 tbsp}.\n\n[Add] @sugar{1/2 cup - 2 tbsp}.\n\n[Add] @milk{3/4 cup + 1-2 tbsp}.";
		for (const factor of [0.5, 1 / 3, 1.7, 7]) {
			const viaApply = applyScale(compiled(body), factor).shopping_list;
			const source = `---\ntitle: 'T'\n---\n\n## Section\n\n${body}\n`;
			const viaCompile = compile(getAST(source), {
				scaleFactor: factor,
			}).shopping_list;
			expect(viaApply).toEqual(viaCompile);
		}
	});
});

describe("termsToBuy", () => {
	it("reads a shopping entry's total, not its parts", () => {
		const [sugar] = entriesOf("[Add] @sugar{1/2 cup - 2 tbsp}.", "sugar");
		expect(termsToBuy(sugar)).toEqual([{ value: 6, unit: "tbsp" }]);
	});

	it("keeps a usage's own terms", () => {
		const usage = {
			_usageId: "1",
			qty: 6,
			unit: "tbsp",
			parts: [
				{ qty: 0.5, unit: "cup" },
				{ qty: 2, unit: "tbsp", minus: true as const },
			],
		};
		expect(termsToBuy(usage)).toHaveLength(2);
	});
});
