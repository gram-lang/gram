import { describe, expect, it } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import {
	formatElement,
	prepareViews,
	render,
	toHTML,
	toMarkdown,
} from "../src/index";

// An ingredient and a piece of cookware may share an id (`@pan{1}`, a pan
// eaten as a pancake, next to `#pan`). The registry holds both, so it cannot
// tell them apart: the views read where each mention was found instead.
const compiled = compile(
	getAST(
		"## Sauce\n\n[Heat] #pan, add @pan{1}, then @butter|@pan{1} in #pan|#skillet.\n",
	),
);

const kinds = (html: string) =>
	[
		...html.matchAll(/<span class="(ingredient|cookware)" data-name="pan"/g),
	].map((m) => m[1]);

describe("an ingredient and a piece of cookware sharing an id", () => {
	it("HTML step: each mention keeps its own kind", () => {
		const html = toHTML(compiled);
		const step = html.match(/<li value="1"[\s\S]*?<\/li>/)?.[0] ?? "";
		expect(kinds(step).slice(0, 2)).toEqual(["cookware", "ingredient"]);
	});

	it("HTML shopping list: the ingredient is an ingredient", () => {
		const html = toHTML(compiled);
		const list =
			html.match(
				/<details class="[^"]*shopping-list[\s\S]*?<\/details>/,
			)?.[0] ?? "";
		expect(list).toContain(
			'<span class="kit-name ingredient" data-name="pan">',
		);
		expect(list).toContain('<span class="kit-name cookware" data-name="pan">');
	});

	it("Markdown: ingredient in bold, cookware in italics", () => {
		const md = toMarkdown(compiled);
		expect(md).toContain("- **pan** (1)");
		expect(md).toContain("**[Heat]** *pan*, add **pan** (1)");
		expect(md).toContain("**butter** or **pan** (1)");
		expect(md).toContain("*pan* or *skillet*");
	});

	it("run sheet: the step reads the same", () => {
		const md = render("runSheet", prepareViews(compiled, {}), "markdown") ?? "";
		expect(md).toContain("*pan*, add **pan**");
	});

	it("formatElement: `_cookware` decides, the registry is only a fallback", () => {
		const section = compiled.sections[0]!;
		const step = section.steps[0]!;
		if (step.type !== "step") throw new Error("expected a step");
		const pans = step.content.filter(
			(t): t is { id: string } & object =>
				typeof t === "object" && "id" in t && t.id === "pan",
		);
		const context = { registry: compiled.registry };
		expect(
			formatElement(pans[1], "md", { ...context, _cookware: section.cookware }),
		).toBe("**pan** (1)");
		// Without a section, the old guess: the registry knows a cookware `pan`.
		expect(formatElement(pans[1], "md", context)).toBe("*pan* (1)");
	});
});
