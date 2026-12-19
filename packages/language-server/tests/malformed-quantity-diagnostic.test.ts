import { describe, it, expect } from "bun:test";
import { parseDocument } from "../src/document-state";
import { provideDiagnostics } from "../src/features/diagnostics";

// Issue #24 made an unreadable `{...}` quantity a parse error rather than a
// silent drop. Since 1.8.0 (#385) closed braces are kept as written and the
// compiler warns on them, so the rest of the recipe still compiles; unclosed
// braces stay a parse error on the opening brace.
describe("malformed quantity diagnostic", () => {
	it("warns on the braces of an unreadable quantity", () => {
		const text = "## T\n\nAdd @sel{1 g/l} to water.\n";
		const diags = provideDiagnostics(parseDocument(text));
		const quantity = diags.filter((d) => d.code === "INVALID_QUANTITY");
		expect(quantity).toHaveLength(1);
		expect(quantity[0]!.severity).toBe(2);
		expect(quantity[0]!.message).toContain('Quantity "1 g/l" of "sel"');
		expect(quantity[0]!.range.start).toEqual({ line: 2, character: 8 });
		expect(quantity[0]!.range.end).toEqual({ line: 2, character: 15 });
	});

	it("underlines the opening brace of an unclosed quantity", () => {
		const text = "## T\n\nAdd @sel{1 g to water.\n";
		const diags = provideDiagnostics(parseDocument(text));
		expect(diags).toHaveLength(1);
		expect(diags[0]!.severity).toBe(1);
		expect(diags[0]!.message).toContain("Unclosed quantity '{1 g to water.'");
		expect(diags[0]!.range.start).toEqual({ line: 2, character: 8 });
	});
});
