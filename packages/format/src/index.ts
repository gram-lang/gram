import { getAST, type RecipeAST } from "@gram-lang/parser";

export interface FormatterChanges {
	/**
	 * @deprecated Since 1.7.0, will be removed in 2.0.0. (Ref: format-lowercased-ids)
	 * Always `0`: the formatter keeps an ingredient's case as written (#386).
	 */
	lowercasedIds: number;
	spacesBeforeBrace: number;
	spacesInsideBraces: number;
	trailingZeros: number;
	quantityOperatorSpacing: number;
	temperatureSpacing: number;
	compositeSeparatorSpacing: number;
	arrowDeclarationSpacing: number;
	headerSpacing: number;
	tabsToSpaces: number;
	consecutiveBlankLines: number;
	trailingWhitespace: number;
	eofNewline: boolean;
}

export function hasChanges(changes: FormatterChanges): boolean {
	return (
		// @remove-in: 2.0.0 [format-lowercased-ids]
		changes.lowercasedIds > 0 ||
		changes.spacesBeforeBrace > 0 ||
		changes.spacesInsideBraces > 0 ||
		changes.trailingZeros > 0 ||
		changes.quantityOperatorSpacing > 0 ||
		changes.temperatureSpacing > 0 ||
		changes.compositeSeparatorSpacing > 0 ||
		changes.arrowDeclarationSpacing > 0 ||
		changes.headerSpacing > 0 ||
		changes.tabsToSpaces > 0 ||
		changes.consecutiveBlankLines > 0 ||
		changes.trailingWhitespace > 0 ||
		changes.eofNewline
	);
}

/** One rule of the formatter, by its key in `FormatterChanges`. */
export type FormatterRule = keyof FormatterChanges;

/** How many times one rule changed the source. */
export interface FormatterChange {
	rule: FormatterRule;
	/** At least 1. `eofNewline` counts 1 when the final newline was added. */
	count: number;
}

/**
 * The rules that changed the source, with their counts, in the order of
 * `FormatterChanges`: data only, so each surface writes them in its own words
 * and language. `[]` when nothing changed.
 */
export function listChanges(changes: FormatterChanges): FormatterChange[] {
	const list: FormatterChange[] = [];
	for (const rule of Object.keys(changes) as FormatterRule[]) {
		const value = changes[rule];
		const count = typeof value === "boolean" ? Number(value) : value;
		if (count > 0) list.push({ rule, count });
	}
	return list;
}

/**
 * The changes as one English line (`2 trailing zeros removed · 1 sum spacing
 * fixed`).
 *
 * @deprecated Since 1.7.0, will be removed in 2.0.0. (Ref: format-summarize-changes)
 * Use `listChanges` and write the counts in the surface's own words.
 */
// @remove-in: 2.0.0 [format-summarize-changes]
export function summarizeChanges(changes: FormatterChanges): string {
	const parts: string[] = [];
	const p = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;
	// @remove-in: 2.0.0 [format-lowercased-ids]
	if (changes.lowercasedIds > 0)
		parts.push(`${p(changes.lowercasedIds, "ID")} lowercased`);
	if (changes.spacesBeforeBrace > 0)
		parts.push(`${p(changes.spacesBeforeBrace, "space")} before brace removed`);
	if (changes.spacesInsideBraces > 0)
		parts.push(`${p(changes.spacesInsideBraces, "brace")} interior trimmed`);
	if (changes.trailingZeros > 0)
		parts.push(`${p(changes.trailingZeros, "trailing zero")} removed`);
	if (changes.quantityOperatorSpacing > 0)
		parts.push(`${p(changes.quantityOperatorSpacing, "sum")} spacing fixed`);
	if (changes.temperatureSpacing > 0)
		parts.push(`${p(changes.temperatureSpacing, "temperature")} spacing fixed`);
	if (changes.compositeSeparatorSpacing > 0)
		parts.push(
			`${p(changes.compositeSeparatorSpacing, "composite separator")} normalized`,
		);
	if (changes.arrowDeclarationSpacing > 0)
		parts.push(
			`${p(changes.arrowDeclarationSpacing, "declaration")} spacing fixed`,
		);
	if (changes.headerSpacing > 0)
		parts.push(`${p(changes.headerSpacing, "header")} spacing normalized`);
	if (changes.tabsToSpaces > 0)
		parts.push(`${p(changes.tabsToSpaces, "tab")} converted to spaces`);
	if (changes.consecutiveBlankLines > 0)
		parts.push(
			`${p(changes.consecutiveBlankLines, "blank line group")} collapsed`,
		);
	if (changes.trailingWhitespace > 0)
		parts.push(
			`${p(changes.trailingWhitespace, "line")} trailing whitespace removed`,
		);
	if (changes.eofNewline) parts.push("EOF newline added");
	return parts.join(" · ");
}

/**
 * Gram's blanks, the only characters the formatter ever strips: a space or a
 * tab, as the grammar's `sp` rule says (`packages/parser/grammar.ohm`). Never
 * `trim()`/`trimEnd()`, which also strip a no-break space, U+3000 or U+FEFF:
 * the parser reads those as text, so a line holding only them is no blank
 * line, and stripping them split its step in two (#200).
 */
const TRAILING_BLANKS = /[ \t]+$/;
const LEADING_BLANKS = /^[ \t]+/;

function trimBlanks(text: string): string {
	return text.replace(LEADING_BLANKS, "").replace(TRAILING_BLANKS, "");
}

/** A line break, as the grammar's `nl` rule says: LF, CRLF or a lone CR. */
const LINE_BREAK = /\r\n|\r|\n/g;

// Splits `---\n...\n---\n` frontmatter from the recipe body. First line is
// exactly "---" (after a byte order mark the parser skips), closed by the
// next line that is exactly "---", trailing blanks aside. Character slicing
// (not a lines-array rebuild) guarantees `frontmatter + body === source`
// always, with no reconstruction edge cases.
function splitFrontmatter(source: string): {
	frontmatter: string;
	body: string;
} {
	const none = { frontmatter: "", body: source };
	const lineBreak = new RegExp(LINE_BREAK);
	let start = 0;
	let first = true;
	for (;;) {
		const match = lineBreak.exec(source);
		const end = match ? match.index : source.length;
		const next = match ? end + match[0].length : source.length;
		let line = source.slice(start, end).replace(TRAILING_BLANKS, "");
		if (first) line = line.replace(/^\uFEFF/, "");
		const isFence = line === "---";
		if (first) {
			if (!match || !isFence) return none;
			first = false;
		} else if (isFence) {
			return { frontmatter: source.slice(0, next), body: source.slice(next) };
		}
		// No closing "---" found: not well-formed frontmatter, so don't
		// swallow the rest of the file into an unterminated block.
		if (!match) return none;
		start = next;
	}
}

/** An operator between two terms of a sum, once spaced (` + `, ` - `). */
const SUM_OPERATOR = / [+-] /;

/** A target after the first character: `5% @&flour`, `1 / 100 g &dough`. */
const HAS_TARGET = /.(?:@&|&)/u;

/**
 * A decimal number whose decimals end in zeros (`1.50`, `2,0`), standing on
 * its own: not inside a longer number, nor part of a name (`v2.0`,
 * `chocolat-70.0`); a `-` before it is a range's or a sign's.
 *
 * Nor a term of a fraction (`1.0/5`, `1/5.0`): the compiler reads neither as
 * a duration (INVALID_DURATION, or a text quantity), and once trimmed to
 * `1/5` it does, so a timer's duration changed (#286). A ratio's ` / ` is never
 * inside one number's range, so its terms are still trimmed.
 */
const DECIMAL_WITH_ZEROS =
	/(?<![\p{L}\d.,_])(?<!\p{L}-)(?<!\/[ \t]*)(\d+)([.,])(\d*?)(0+)(?![\d.,]\d)(?!\d)(?![ \t]*\/)/gu;

/**
 * Removes the trailing decimal zeros of every number in a quantity's
 * braces, after a point or a comma (`1,50` → `1,5`, `2.0` → `2`). A comma
 * followed by exactly three digits (`1,000`) is left as written: it may be a
 * thousands separator, which the compiler flags (AMBIGUOUS_NUMBER), and
 * stripping it would hide the question. A target (`@&b`, `&dough`) is a
 * name and keeps its digits.
 */
function trimTrailingZeros(inner: string): {
	text: string;
	count: number;
} {
	const target = HAS_TARGET.exec(inner);
	const end = target ? target.index + 1 : inner.length;
	let count = 0;
	const amount = inner
		.slice(0, end)
		.replace(
			DECIMAL_WITH_ZEROS,
			(match, n: string, sep: string, digits: string, zeros: string) => {
				if (sep === "," && digits.length + zeros.length === 3) return match;
				count++;
				return digits ? `${n}${sep}${digits}` : n;
			},
		);
	return { text: amount + inner.slice(end), count };
}

/** What a brace belongs to, read from the AST (see `collectSpans`). */
type ElementKind =
	| "ingredient"
	| "timer"
	| "temperature"
	| "cookware"
	| "checkpoint"
	| "bindings";

interface Range {
	start: number;
	end: number;
}

/**
 * A stretch of the source the parser reads as one thing, whose text the
 * compiler keeps as written: an element, a comment, a step's action, a
 * section's title, a declaration. Rules 9-11 never touch it (#218). An
 * element (`kind`) also gets rules 1-5; `numbers` are the spellings the
 * parser read as numbers there, the only text rules 4 and 5 may touch
 * (#213).
 */
interface Span extends Range {
	kind?: ElementKind;
	numbers: Range[];
	/** A sum of quantities (`{1 cup + 1 tbsp}`): rule 4b spaces it. */
	compound: boolean;
}

interface Located {
	type?: string;
	loc?: Range;
	[key: string]: unknown;
}

interface NumberValue {
	text?: string;
}

const KIND_OF: Record<string, ElementKind> = {
	Ingredient: "ingredient",
	Composite: "ingredient",
	Reference: "ingredient",
	Timer: "timer",
	Temperature: "temperature",
	Cookware: "cookware",
	Checkpoint: "checkpoint",
};

/** Nodes whose whole text the compiler keeps as written, with no rule. */
const VERBATIM = new Set(["Comment", "IntermediateDecl"]);

/**
 * Where `text` is written: at `at`, or else after the next `{` before
 * `end` and the blanks that follow it. Null when it is not found there:
 * a number the formatter cannot place is left as written.
 */
function locate(
	source: string,
	text: string | undefined,
	at: number,
	end: number,
): Range | null {
	if (!text) return null;
	if (source.startsWith(text, at)) return { start: at, end: at + text.length };
	const brace = source.indexOf("{", at);
	if (brace === -1 || brace >= end) return null;
	const start = skipBlanks(source, brace + 1);
	return source.startsWith(text, start)
		? { start, end: start + text.length }
		: null;
}

function skipBlanks(source: string, at: number): number {
	let p = at;
	while (source[p] === " " || source[p] === "\t") p++;
	return p;
}

/** `text` written after `from`, past the blanks, a `/` and the blanks. */
function locateAfterSlash(
	source: string,
	text: string | undefined,
	from: number,
): Range | null {
	if (!text) return null;
	let p = skipBlanks(source, from);
	if (source[p] !== "/") return null;
	p = skipBlanks(source, p + 1);
	return source.startsWith(text, p) ? { start: p, end: p + text.length } : null;
}

/**
 * The numbers the parser read in an element's quantity, where they are
 * written. A text quantity (`TextQuantity`, a temperature's `text`) and a
 * unit with no number (`{%1.0}`) have none: their text is the compiler's
 * to show as written.
 */
function quantityNumbers(
	q: Located | null | undefined,
	source: string,
): Range[] {
	if (!q?.loc) return [];
	const { start, end } = q.loc;
	const found: (Range | null)[] = [];
	switch (q.type) {
		case "Quantity":
			found.push(
				locate(source, (q.value as NumberValue | undefined)?.text, start, end),
			);
			break;
		case "CompoundQuantity":
			for (const term of q.terms as {
				value: NumberValue | null;
				loc?: Range;
			}[]) {
				if (term.loc)
					found.push(locate(source, term.value?.text, term.loc.start, end));
			}
			break;
		case "RelativeQuantity":
			found.push(locate(source, q.text as string | undefined, start, end));
			break;
		case "RatioQuantity": {
			// A timer's numerator is a duration (`15.0 min`), read from
			// `durationRaw`; an ingredient's is a number.
			const numerator = q.numerator as { value: NumberValue | null };
			const denominator = q.denominator as { value: NumberValue | null };
			const duration = q.durationRaw as string | undefined;
			const first = locate(
				source,
				duration ?? numerator.value?.text,
				start,
				end,
			);
			found.push(first);
			// The denominator's number, right after the `/`.
			const unitEnd = first ? source.indexOf("/", first.end) : -1;
			if (unitEnd !== -1 && unitEnd < end) {
				found.push(locateAfterSlash(source, denominator.value?.text, unitEnd));
			}
			break;
		}
	}
	return found.filter((r): r is Range => r !== null && r.end <= end);
}

/** The numbers of an element of the given AST node. */
function elementNumbers(n: Located, source: string): Range[] {
	if (n.type === "Temperature") {
		const value = n.value as NumberValue | null | undefined;
		if (n.text || !value || !n.loc) return [];
		const at = locate(source, value.text, n.loc.start, n.loc.end);
		return at ? [at] : [];
	}
	return quantityNumbers(n.quantity as Located | null | undefined, source);
}

/** A section anchor's number (`~{-1.50 h}`), when the parser read one. */
function anchorNumbers(retro: Located, source: string): Range[] {
	if (retro.value === null || retro.value === undefined || !retro.loc)
		return [];
	const raw = retro.raw as string;
	const unit = retro.unit as string | null;
	const number = trimBlanks(
		unit && raw.endsWith(unit) ? raw.slice(0, raw.length - unit.length) : raw,
	);
	const at = locate(source, number, retro.loc.start, retro.loc.end);
	return at ? [at] : [];
}

/**
 * Every stretch of the recipe the parser reads as one thing, in source
 * order (see `Span`). A section title, a preparation, a comment or plain
 * text is no element, so a `@Word` or a `{ 1.0 }` in them stays as
 * written (#201). An ingredient's span stops where its composite parent
 * starts (`@a{1}<@b{2}`: two spans); the `~{…}` of a header or of an
 * `@use` is a timer's, and the `{ &a, &b }` of an `@use` is its bindings'.
 */
function collectSpans(
	node: unknown,
	source: string,
	spans: Span[] = [],
): Span[] {
	if (Array.isArray(node)) {
		for (const child of node) collectSpans(child, source, spans);
		return spans;
	}
	if (!node || typeof node !== "object") return spans;
	const n = node as Located;
	const verbatim = (start: number, end: number) =>
		spans.push({ start, end, numbers: [], compound: false });
	const kind = n.type ? KIND_OF[n.type] : undefined;
	if (kind && n.loc) {
		const composite = n.composite as Located | null | undefined;
		const end = composite?.loc ? composite.loc.start : n.loc.end;
		const quantity = n.quantity as Located | null | undefined;
		spans.push({
			kind,
			start: n.loc.start,
			end,
			numbers: elementNumbers(n, source).filter((r) => r.end <= end),
			compound: quantity?.type === "CompoundQuantity",
		});
		if (composite) collectSpans(composite, source, spans);
		return spans;
	}
	if (n.type && VERBATIM.has(n.type) && n.loc) {
		verbatim(n.loc.start, n.loc.end);
		return spans;
	}
	// A step's `[action]`, kept as written.
	if (n.type === "Step" && n.loc && typeof n.action === "string") {
		const open = n.loc.start;
		const at = source[open] === "[" ? source.indexOf(n.action, open + 1) : -1;
		const close = at === -1 ? -1 : source.indexOf("]", at + n.action.length);
		if (close !== -1) verbatim(open, close + 1);
	}
	// A section's title, kept as written (its anchor and declaration are
	// spans of their own).
	if (n.type === "Section" && n.loc && typeof n.title === "string" && n.title) {
		const at = source.startsWith("##", n.loc.start)
			? source.indexOf(n.title, n.loc.start + 2)
			: -1;
		if (at !== -1) verbatim(at, at + n.title.length);
	}
	const retro = n.retroPlanning as Located | null | undefined;
	if (n.type === "ImportDecl" && n.loc) {
		// After the specifier's closing quote: the specifier may hold a `{`.
		const line = source.slice(n.loc.start, n.loc.end);
		const open = line.indexOf('"');
		const quote = line.indexOf('"', open + 1);
		if (open !== -1 && quote !== -1) {
			verbatim(n.loc.start + open, n.loc.start + quote + 1);
		}
		spans.push({
			kind: "bindings",
			start: n.loc.start + quote + 1,
			end: retro?.loc ? retro.loc.start : n.loc.end,
			numbers: [],
			compound: false,
		});
	}
	if (retro?.loc) {
		spans.push({
			kind: "timer",
			start: retro.loc.start,
			end: retro.loc.end,
			numbers: anchorNumbers(retro, source),
			compound: false,
		});
	}
	for (const [key, value] of Object.entries(n)) {
		if (key !== "retroPlanning" && key !== "loc") {
			collectSpans(value, source, spans);
		}
	}
	return spans;
}

/**
 * The spans of `source`, or null when it does not parse. `ast`, when given,
 * is `source`'s own AST: read as it is, never parsed again nor changed.
 */
function parseSpans(source: string, ast?: RecipeAST): Span[] | null {
	try {
		return collectSpans(ast ?? getAST(source), source).sort(
			(a, b) => a.start - b.start,
		);
	} catch {
		return null;
	}
}

/**
 * One space around each operator of a sum: a `+` between an amount and a
 * number, a `-` only after a unit (`1 cup-2 tbsp`), never between two
 * numbers, where it is a range (`1-2 cups`).
 */
function spaceSumOperators(inner: string): string {
	return inner
		.replace(/(?<=[\p{L}\d%.])[ \t]*\+[ \t]*(?=[\d\p{No}])/gu, " + ")
		.replace(/(?<=[\p{L}%])[ \t]*-[ \t]*(?=[\d\p{No}])/gu, " - ");
}

/**
 * Rules 4 and 5 on the numbers the parser read in a span (offsets relative
 * to it), right to left so that the earlier offsets hold. Rule 4 removes
 * a number's trailing decimal zeros ({500.0g} → {500g}, {1.50-2.50 cup},
 * ~{1.50 h}); rule 5 the blanks between a number and a `°` ({180 °C} →
 * {180°C}). The text around them (a unit, a text quantity) stays as
 * written (#213).
 */
function formatNumbers(
	span: string,
	numbers: Range[],
	changes: FormatterChanges,
): string {
	let text = span;
	for (const { start, end } of [...numbers].sort((a, b) => b.start - a.start)) {
		const zeros = trimTrailingZeros(text.slice(start, end));
		changes.trailingZeros += zeros.count;
		let after = text.slice(end);
		const gap = /^[ \t]+(?=°)/.exec(after);
		if (gap) {
			changes.temperatureSpacing++;
			after = after.slice(gap[0].length);
		}
		text = text.slice(0, start) + zeros.text + after;
	}
	return text;
}

/**
 * Rules 2-5 on one element's span (`@Flour {500.0 g}(sifted)`, `~{1.50 h}`,
 * `={ ribbon stage }`). Its head runs up to its braces, or to its
 * preparation's `(` when it has no braces; only braces before any `(` are
 * the element's own, so a `{` in a preparation stays as written. No rule
 * crosses a line break (LF, CRLF or a lone CR, as for the parser): a brace
 * whose `}` is on another line is left alone.
 */
function formatElement(
	original: string,
	kind: ElementKind,
	numbers: Range[],
	compound: boolean,
	changes: FormatterChanges,
): string {
	const span = formatNumbers(original, numbers, changes);
	const open = span.search(/[{(]/);
	const hasBraces = open !== -1 && span[open] === "{";
	let head = open === -1 ? span : span.slice(0, open);
	const rest = open === -1 ? "" : span.slice(open);

	if (kind === "ingredient") {
		// Rule 1 is gone: an ingredient keeps its case as written, since that
		// case is its displayed name (`@Carambar` shows `Carambar`, #386).
		// `changes.lowercasedIds` stays 0.
		// Rule 2: Remove space between @id and opening brace (@ing {10g} → @ing{10g})
		if (hasBraces) {
			head = head.replace(/(@[a-zA-Z][a-zA-Z0-9_-]*)[ \t]+$/, (_, id) => {
				changes.spacesBeforeBrace++;
				return id;
			});
		}
	}
	if (!hasBraces) return head + rest;

	const braces = /^\{([^{}\r\n]*)\}/.exec(rest);
	if (!braces) return head + rest;
	return `${head}{${formatBraces(braces[1] ?? "", kind, compound, changes)}}${rest.slice(braces[0].length)}`;
}

/** Rules 3 and 4b on an element's braces (rules 4 and 5 have run). */
function formatBraces(
	original: string,
	kind: ElementKind,
	compound: boolean,
	changes: FormatterChanges,
): string {
	// Rule 3: Trim spaces inside braces ({ 10g } → {10g})
	const inner = trimBlanks(original);
	if (inner !== original) changes.spacesInsideBraces++;

	// Rule 4b: A sum of quantities, in an ingredient's braces only (`@…{`,
	// `<@…{`, `&…{`; never a timer's `~{1h30-2h}` nor a temperature's):
	// one space around each operator (rule 4 has trimmed its terms). A
	// quantity relative to a target (`5% @&chocolat-70`) is never a sum:
	// spacing the `-` of its target's name would rename the target.
	if (kind === "ingredient" && compound && !HAS_TARGET.test(inner)) {
		const spaced = spaceSumOperators(inner);
		if (SUM_OPERATOR.test(spaced) && spaced !== inner) {
			changes.quantityOperatorSpacing++;
			return spaced;
		}
	}
	return inner;
}

/** The start of a section header line: `##`, not `###` (rules 6 and 8). */
const HEADER_LINE = /^##(?!#)/;

/**
 * Rules 6-8, the repairs: textual, line by line, run before the parser reads
 * the text, so that a `< @` it would reject is already a composite.
 */
function repair(text: string, changes: FormatterChanges): string {
	let out = text;
	// Rule 6 (from language-server): normalize composite separator spacing
	// (@ingA{} < @ingB{} → @ingA{}<@ingB{}). Tabs included: left to rule 9,
	// `<\t@` became `<    @` and needed a second pass (#204). Unlike
	// `trimBlanks` (#200), which strips only the grammar's blanks so as not to
	// turn a line of text into a blank line, this repair takes every Unicode
	// horizontal blank (a no-break space, U+3000…): kitchen flags
	// SPACED_COMPOSITE whatever blank surrounds `<`, so the repair must glue
	// what it flags. Never `\s`: the rule runs before the parser finds the
	// steps, and a line break taken here would merge two steps or a comment.
	// Never on a section header (`##`, not `###`, as rule 8 reads it): its
	// title is text, kept as written, and holds no element. Glued there,
	// `## Zest <@lemon` changed the title, and `## <@s` lost the blank after
	// `##` that rule 8 put back, reporting two changes at every pass (#291).
	out = out.replace(
		/[^\S\r\n]*<[^\S\r\n]*@/g,
		(match, offset: number, whole: string) => {
			const lineStart =
				Math.max(
					whole.lastIndexOf("\n", offset - 1),
					whole.lastIndexOf("\r", offset - 1),
				) + 1;
			if (HEADER_LINE.test(whole.slice(lineStart, lineStart + 3))) {
				return match;
			}
			if (match !== "<@") changes.compositeSeparatorSpacing++;
			return "<@";
		},
	);

	// Rule 7 (from language-server): normalize ->&name {} → ->&name{}
	// (handles single and multi-word names)
	out = out.replace(/->&([^{\r\n]+?)[ \t]+\{\}/g, (_, name) => {
		changes.arrowDeclarationSpacing++;
		return `->&${name}{}`;
	});

	// Rule 8 (from language-server): ensure exactly one space after a section
	// header's hashes (##Title, ##  Title → ## Title). Distinct from Rule 12
	// below (blank lines *before* a header) — this is the space *within* the
	// header line itself. Must match exactly "##" and not "###" (grammar.ohm's
	// `header = "##" sp+ title ...` — there is no single- or triple-hash
	// header form; Rule 12 below draws the same "##, not ###" line) — a
	// `{1,3}` quantifier here previously also matched a bare `#cookware`
	// reference at the start of a line (e.g. `#pan(20cm)`) and corrupted it
	// into `# pan(20cm)`, which the parser no longer recognizes as cookware
	// at all (found via the audit/ tool's calibration check against the
	// human-verified docs corpus, see cookware.md's `#pan`/`#ramekins` examples).
	out = out.replace(/^(##(?!#))[ \t]*(?=\S)/gm, (match, hashes: string) => {
		const normalized = `${hashes} `;
		if (match !== normalized) changes.headerSpacing++;
		return normalized;
	});
	return out;
}

export interface FormatOptions {
	/**
	 * The AST of `source`, as `getAST(source)` returns it, when the caller
	 * already has it (an editor keeps one per open document): the formatter
	 * then skips its own parse, most of its cost on a long recipe. It is
	 * read, never changed, and used only when the formatter's repairs leave
	 * the text as it was; otherwise the repaired text is parsed as before.
	 * An AST of another text gives a wrong result. Since 1.7.0.
	 */
	ast?: RecipeAST;
}

/**
 * The CLI (`gram format`, 9 rules, whole-body regexes) and the
 * language server (`format on save`, ~6 rules, line-by-line) used to be two
 * independent implementations with disjoint rule sets — a recipe formatted
 * by one and re-opened by the other could still show further changes,
 * defeating the point of a formatter (no fixed point between the two
 * surfaces). This is the single canonical implementation both now call:
 * every rule either tool had is here, exactly once.
 */
export function formatGram(
	source: string,
	options: FormatOptions = {},
): {
	content: string;
	changes: FormatterChanges;
} {
	const changes: FormatterChanges = {
		// @remove-in: 2.0.0 [format-lowercased-ids]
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

	// Rules 1-9 below operate on gram syntax (@ids, {quantities}, temperatures,
	// composites, declarations, headers) that only ever exists in the recipe
	// body — frontmatter is plain YAML. Running them over the whole source
	// used to silently rewrite frontmatter values,
	// e.g. lowercasing the domain of `author: Jean@Example.com`.
	// Order: the repairs (rules 6-8) first, then rules 1-5 on the elements
	// the parser finds in the repaired text, then rules 9-12.
	// The fenced block opening the file is frontmatter only when the parser reads
	// it as frontmatter too. Since #383 it reads every closed block opening
	// the file as frontmatter (the lines that are not `key: value` are left
	// out with a warning), but a block that once held a step got rule 10,
	// which stripped a blank inside its comment (#284): any span the parser
	// finds inside the block still makes it body, repaired like the rest.
	// This is also how a block after a `//` comment is handled (#400): the
	// comment is a span, so the whole text is body, and the parser finds no
	// element in the block to touch. Decided on the repaired text, never the raw one: a file only the
	// repairs make readable would otherwise change its mind at the second pass.
	// A file that still does not parse keeps the textual split.
	const split = splitFrontmatter(source);
	let frontmatter = split.frontmatter;
	// The caller's AST is the source's: it stands for the repaired text only
	// when the repairs left the source as it was.
	const astOf = (text: string) => (text === source ? options.ast : undefined);
	let body = repair(split.body, changes);
	let spans = parseSpans(frontmatter + body, astOf(frontmatter + body));
	if (frontmatter && spans?.some((span) => span.start < frontmatter.length)) {
		body = repair(frontmatter, changes) + body;
		frontmatter = "";
		spans = parseSpans(body, astOf(body));
	}

	// Rules 1-5 below touch the elements the parser finds, and only them:
	// they run after the repairs (rules 6-8) so that a `< @` the parser
	// rejects is already a composite. A file that still does not parse
	// keeps its text: the whitespace rules (9-12) are all it gets.
	// The source is cut into segments: the stretches the compiler keeps as
	// written (`verbatim`: elements, comments, actions, titles), which rules
	// 9-11 leave alone (#218), and the rest, which they normalize.
	const repaired = frontmatter + body;
	const segments: { text: string; verbatim: boolean }[] = [
		{ text: frontmatter, verbatim: false },
	];
	let cursor = frontmatter.length;
	for (const span of spans ?? []) {
		if (span.start < cursor) continue;
		segments.push({
			text: repaired.slice(cursor, span.start),
			verbatim: false,
		});
		const text = repaired.slice(span.start, span.end);
		segments.push({
			text: span.kind
				? formatElement(
						text,
						span.kind,
						span.numbers.map(({ start, end }) => ({
							start: start - span.start,
							end: end - span.start,
						})),
						span.compound,
						changes,
					)
				: text,
			verbatim: true,
		});
		cursor = span.end;
	}
	segments.push({ text: repaired.slice(cursor), verbatim: false });

	let last = segments.length - 1;
	while (last >= 0 && segments[last]?.text.length === 0) last--;
	const normalized = segments.map(({ text, verbatim }, i) => {
		if (verbatim) {
			// Every line break as LF, the only change a verbatim text gets: the
			// parser reads any line break in a block comment as LF (#219).
			return text.replace(/\r\n?/g, () => {
				changes.trailingWhitespace++;
				return "\n";
			});
		}
		let out = text;
		// Rule 9 (from language-server): tabs → 4 spaces, in the body only
		// (frontmatter is YAML)
		if (i > 0) {
			out = out.replace(/\t/g, () => {
				changes.tabsToSpaces++;
				return "    ";
			});
		}

		// Rule 10: Trim trailing blanks line by line, and write every line
		// break as LF (a CRLF's or a lone CR's file comes out with LF only).
		// Frontmatter included: rules 10-12 are generic hygiene.
		out = out.replace(
			i === last ? /[ \t]*(?:\r\n|\r|\n)|[ \t]+$/g : /[ \t]*(?:\r\n|\r|\n)/g,
			(match) => {
				if (match !== "\n") changes.trailingWhitespace++;
				return /[\r\n]$/.test(match) ? "\n" : "";
			},
		);

		// Rule 11: Collapse 3+ consecutive newlines to 2 (exactly one blank line,
		// everywhere — steps, sections, headers alike). Gram's canonical style is
		// a single blank line between every step and/or section (see
		// CLAUDE.local.md's "Gram syntax gotcha" and packages/kitchen/tests/
		// fixtures/valid/*.gram) — never zero (that merges two lines into one
		// step, a semantic change the formatter must never make on its own) and
		// never two-or-more (purely cosmetic excess this rule removes). This used
		// to cap at 2 blank lines and then separately *promote* a single blank
		// line before a `##` header up to 2 (former Rule 12) — backwards from the
		// actual convention, caught by the audit/ tool's calibration check
		// flagging otherwise-correct, human-verified docs examples as
		// "non-canonical". Collapsing to 1 blank line uniformly here already
		// produces the right result before headers too, so the header-specific
		// promotion rule is gone; nothing needs promoting since 1 blank line is
		// now the target everywhere. A verbatim text starts and ends on no line
		// break, so no run of them spans two segments.
		out = out.replace(/\n{3,}/g, () => {
			changes.consecutiveBlankLines++;
			return "\n\n";
		});
		// The frontmatter keeps the line break of its closing `---`, so the body
		// that follows it starts on the blank lines alone: two line breaks there
		// are already two blank lines. Brought down to one, as everywhere else.
		if (i === 1 && segments[0]?.text) {
			out = out.replace(/^\n{2,}/, () => {
				changes.consecutiveBlankLines++;
				return "\n";
			});
		}
		return out;
	});
	let content = normalized.join("");

	// Rule 12: Ensure single newline at EOF (rule 10 has left no blank at the
	// end of a line, nor any line break but LF)
	const trimmedEnd = content.replace(/\n+$/, "");
	const withEof = `${trimmedEnd}\n`;
	if (withEof !== content) changes.eofNewline = true;
	content = withEof;

	return { content, changes };
}
