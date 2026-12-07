import {
	type FormatterChanges,
	type FormatterRule,
	listChanges,
} from "@gram-lang/format";

/**
 * What `gram format` says of each rule, as English like the rest of its
 * output: the thing counted (one, many) and what happened to it. Keyed by
 * every rule, so a new rule of the formatter does not build without its words.
 */
const RULE_WORDS: Record<FormatterRule, [string, string, string]> = {
	// @remove-in: 2.0.0 [format-lowercased-ids]
	lowercasedIds: ["ID", "IDs", "lowercased"],
	spacesBeforeBrace: ["space", "spaces", "before brace removed"],
	spacesInsideBraces: ["brace", "braces", "interior trimmed"],
	trailingZeros: ["trailing zero", "trailing zeros", "removed"],
	quantityOperatorSpacing: ["sum", "sums", "spacing fixed"],
	temperatureSpacing: ["temperature", "temperatures", "spacing fixed"],
	compositeSeparatorSpacing: [
		"composite separator",
		"composite separators",
		"normalized",
	],
	arrowDeclarationSpacing: ["declaration", "declarations", "spacing fixed"],
	headerSpacing: ["header", "headers", "spacing normalized"],
	tabsToSpaces: ["tab", "tabs", "converted to spaces"],
	consecutiveBlankLines: ["blank line group", "blank line groups", "collapsed"],
	trailingWhitespace: ["line", "lines", "trailing whitespace removed"],
	eofNewline: ["EOF newline", "EOF newlines", "added"],
};

/** The changes of one file as one line: `2 trailing zeros removed · 1 sum spacing fixed`. */
export function formatSummary(changes: FormatterChanges): string {
	return listChanges(changes)
		.map(({ rule, count }) => {
			const [one, many, what] = RULE_WORDS[rule];
			if (rule === "eofNewline") return `${one} ${what}`;
			return `${count} ${count === 1 ? one : many} ${what}`;
		})
		.join(" · ");
}
