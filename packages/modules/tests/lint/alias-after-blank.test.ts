import { describe, expect, it } from "bun:test";
import { applyPreferredFixes } from "../../src/lint";
import { applyFix, lintCode, lintText, URI } from "./lint-helpers";

const TITLE = "---\ntitle: T\n---\n\n";

// `@salt: fine{2 g}`: the blank after the colon closes the name since 1.6.0.
// The fix glues the alias back, so `gram check --fix` restores the quantity.
describe("ALIAS_AFTER_BLANK fix", () => {
	const fixed = (step: string) => {
		const text = `${TITLE}${step}\n`;
		const [d] = lintCode("ALIAS_AFTER_BLANK", text);
		expect(d?.fixes).toHaveLength(1);
		const fix = d!.fixes![0]!;
		expect(fix.isPreferred).toBe(true);
		return { fix, out: applyFix(text, fix) };
	};

	it("glues the alias to the colon", () => {
		const { fix, out } = fixed("Add @salt: fine{2 g}.");
		expect(fix.title).toBe("Glue the alias to the colon: @salt:fine{2 g}");
		expect(out).toBe(`${TITLE}Add @salt:fine{2 g}.\n`);
	});

	it("keeps a multi-word name and removes every blank around the colon", () => {
		expect(fixed("Add @dry white wine: wine{10 ml} and stir.").out).toBe(
			`${TITLE}Add @dry white wine:wine{10 ml} and stir.\n`,
		);
		expect(fixed("Add @salt :\t fine{2 g}.").out).toBe(
			`${TITLE}Add @salt:fine{2 g}.\n`,
		);
		expect(fixed("Heat #big pan: hot{} now.").out).toBe(
			`${TITLE}Heat #big pan:hot{} now.\n`,
		);
	});

	it("brings the quantity back, and changes nothing on a second pass", () => {
		const text = `${TITLE}Add @salt: fine{2 g} and @dry white wine: wine{10 ml}.\n`;
		const first = applyPreferredFixes(text, URI, lintText(text));
		expect(first.text).toBe(
			`${TITLE}Add @salt:fine{2 g} and @dry white wine:wine{10 ml}.\n`,
		);
		expect(lintCode("ALIAS_AFTER_BLANK", first.text)).toEqual([]);
		const second = applyPreferredFixes(first.text, URI, lintText(first.text));
		expect(second.text).toBe(first.text);
	});

	it("offers no fix when the alias holds a colon (#466)", () => {
		// No glued form keeps the quantity: the slip is flagged, nothing
		// is rewritten, and `gram check --fix` leaves the line as written.
		const text = `${TITLE}Mix @salt: fine: grey{2 g} now.\n`;
		const [d] = lintCode("ALIAS_AFTER_BLANK", text);
		expect(d).toBeDefined();
		expect(d?.fixes ?? []).toEqual([]);
		expect(applyPreferredFixes(text, URI, lintText(text)).text).toBe(text);
	});
});
