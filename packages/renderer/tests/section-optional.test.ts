import { describe, expect, it } from "bun:test";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import { toHTML, toMarkdown } from "../src/index";

// The section's ingredient list shows "(optional)" like the step and the
// shopping list do (#401).
const SOURCE =
	"---\ntitle: Salad\n---\n\nToss @lettuce{1} with @?parsley{5 g} and @?croutons{}.\n";

describe("section ingredient list: optional ingredients (#401)", () => {
	it("marks them in Markdown", () => {
		const md = toMarkdown(compile(getAST(SOURCE)));
		const kit = md.slice(md.indexOf("**Ingredients**"));
		expect(kit).toContain("- **lettuce** (1)\n");
		expect(kit).toContain("- **parsley** (5 g) (optional)\n");
		expect(kit).toContain("- **croutons** (optional)\n");
	});

	it("marks them in HTML", () => {
		const html = toHTML(compile(getAST(SOURCE)));
		const start = html.indexOf('<div class="section-ingredients');
		const kit = html.slice(start, html.indexOf("</ul>", start));
		expect(kit).toContain(
			'data-name="parsley">parsley <span class="opt">(optional)</span>',
		);
		expect(kit).toContain(
			'data-name="croutons">croutons <span class="opt">(optional)</span>',
		);
		expect(kit).toContain('data-name="lettuce">lettuce</span>');
	});
});
