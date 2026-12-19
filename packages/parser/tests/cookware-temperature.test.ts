import { describe, expect, it } from "bun:test";
import { ASTNodeType, getAST } from "../src/index";

const cookwareOf = (source: string): any => {
	const ast = getAST(source) as any;
	return ast.children[0].children[0].children.find(
		(c: any) => c.type === ASTNodeType.Cookware,
	);
};

// `#oven{180°C}`: a temperature in cookware braces. Since 1.8.0 the tool is
// read with no count and its braces are kept aside (`unreadQuantity`); the
// compiler points to `^oven{180°C}` (INVALID_QUANTITY, #385).
describe("a temperature in cookware braces", () => {
	it("keeps the braces aside and reads the tool with no count", () => {
		const oven = cookwareOf("## Bake\n\nPreheat the #oven{180°C}.\n");
		expect(oven.name).toBe("oven");
		expect(oven.quantity.value).toBeUndefined();
		expect(oven.unreadQuantity).toMatchObject({
			type: ASTNodeType.TextQuantity,
			value: "180°C",
		});
		const start = "## Bake\n\nPreheat the #oven".length;
		expect(oven.unreadQuantity.loc).toEqual({ start, end: start + 7 });
	});

	it("reads °F, spaces, and a multi-word name", () => {
		expect(
			cookwareOf("## Cuire\n\nPréchauffer le #four{180 °F}.\n").unreadQuantity
				.value,
		).toBe("180 °F");
		expect(
			cookwareOf("## Bake\n\nHeat the #dutch oven{220 ° C}.\n"),
		).toMatchObject({
			name: "dutch oven",
			unreadQuantity: { value: "220 ° C" },
		});
	});
});
