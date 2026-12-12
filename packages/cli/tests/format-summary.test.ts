import { describe, expect, it } from "bun:test";
import type { FormatterChanges } from "@gram-lang/format";
import { formatSummary } from "../src/ui/format-summary";

const NONE: FormatterChanges = {
	lowercasedIds: 0,
	spacesBeforeBrace: 0,
	spacesInsideBraces: 0,
	trailingZeros: 0,
	quantityOperatorSpacing: 0,
	temperatureSpacing: 0,
	compositeSeparatorSpacing: 0,
	arrowDeclarationSpacing: 0,
	headerSpacing: 0,
	tabsToSpaces: 0,
	consecutiveBlankLines: 0,
	trailingWhitespace: 0,
	eofNewline: false,
};

describe("the summary of gram format", () => {
	it("says nothing when nothing changed", () => {
		expect(formatSummary(NONE)).toBe("");
	});

	it("counts each rule in one line, one or many", () => {
		expect(
			formatSummary({
				...NONE,
				trailingZeros: 2,
				quantityOperatorSpacing: 1,
				eofNewline: true,
			}),
		).toBe(
			"2 trailing zeros removed · 1 sum spacing fixed · EOF newline added",
		);
	});

	it("writes the plural of a word that is not just an s away", () => {
		expect(formatSummary({ ...NONE, consecutiveBlankLines: 3 })).toBe(
			"3 blank line groups collapsed",
		);
	});
});
