import * as ohm from "ohm-js";
import { grammarContent } from "./grammar-content";
import {
	type Location,
	type Meta,
	type RecipeAST,
	type UnreadFrontmatter,
	type UnreadFrontmatterKind,
	type RetroPlanningAST,
	type SectionAST,
	type StepAST,
	type TextAST,
	type IngredientAST,
	type CompositeAST,
	type CookwareAST,
	type QuantityAST,
	type CompoundQuantityAST,
	type QuantityTermAST,
	type QuantityValueAST,
	type RelativeQuantityAST,
	type RatioQuantityAST,
	type RatioTermAST,
	type TextQuantityAST,
	type ReferenceAST,
	type TimerAST,
	type TemperatureAST,
	type CheckpointAST,
	type CommentAST,
	type AlternativeAST,
	type IntermediateDecl,
	type Modifier,
	type ImportDecl,
	type ImportBinding,
	ASTNodeType,
} from "./types";

export * from "./types";
export * from "./guards";

/**
 * Thrown by `getAST` on a syntax error. `message` is ohm-js's human-readable
 * prose (source excerpt included) — keep using it for display. `offset` and
 * `expected` are the portable, structured parts of the same failure: a plain
 * character offset into `input` and a description of what was expected there.
 * A future non-JS parser implementation only needs to reproduce these two
 * fields, not ohm's exact wording.
 */
export class GramParseError extends Error {
	readonly offset: number;
	readonly expected: string;

	constructor(message: string, offset: number, expected: string) {
		super(message);
		this.name = "GramParseError";
		this.offset = offset;
		this.expected = expected;
	}
}

// Load Grammar
const grammar = ohm.grammar(grammarContent);

// ----------------------------------------------------------------------------
// HELPERS
// ----------------------------------------------------------------------------

const clean = (str: string) => str.trim();

/**
 * An element's name, its edges cleaned: blanks, and the invisible format
 * characters (`\p{Cf}`: U+200F, U+200B, U+FEFF…) an author may type next to
 * a sigil. The id already loses them (kitchen's slugify); kept in the name,
 * a bidi mark could flip how it is shown. One inside the name stays (a ZWJ
 * joins an emoji, a ZWNJ is Persian spelling), and a name made only of them
 * is kept as written rather than left empty.
 */
const cleanName = (str: string) =>
	str.replace(/^[\s\p{Cf}]+|[\s\p{Cf}]+$/gu, "") || clean(str);

/**
 * Drops the blanks (`sp`: spaces, tabs) ending a step's line: they are not
 * content, since the formatter strips them (rule 10). Kept, `n \nS` read
 * "n " where its formatted `n\nS` read "n" (#200).
 */
function trimLineEnd(nodes: StepAST["children"]): StepAST["children"] {
	const last = nodes.at(-1);
	if (last?.type !== ASTNodeType.Text) return nodes;
	const value = last.value.replace(/[ \t]+$/, "");
	if (value === last.value) return nodes;
	if (value === "") return trimLineEnd(nodes.slice(0, -1));
	const trimmed = { ...last, value };
	if (last.loc) {
		trimmed.loc = {
			...last.loc,
			end: last.loc.end - (last.value.length - value.length),
		};
	}
	return [...nodes.slice(0, -1), trimmed];
}

/**
 * Raises the readable error for a "{...}" glued to an element that isn't a
 * valid quantity (see `malformedBraces` in grammar.ohm). Without it the element
 * silently fell back to its bare form and the braces leaked into prose.
 */
function throwMalformedQuantity(
	kind: string,
	name: string,
	braces: ohm.Node,
	example: string,
	hint = "a number and/or a unit",
): never {
	const raw = braces.sourceString;
	// A ratio glued to its slash (`{1/100g @&flour}`) reads as a fraction:
	// say how to write the ratio rather than what a quantity is.
	const glued = GLUED_RATIO.test(raw);
	const what = glued ? "a ratio with a space around its slash" : hint;
	const sample = glued ? "{1 / 100 g @&flour}" : example;
	const target = name ? `${kind} '${name}'` : kind;
	const problem = raw.endsWith("}")
		? `Invalid quantity '${raw}' for ${target}`
		: `Unclosed quantity '${raw}' for ${target} (missing '}')`;
	throwBracesError(
		problem,
		`${what}, e.g. ${sample}`,
		`a valid quantity in braces, e.g. ${sample}`,
		braces.source.startIdx,
	);
}

/**
 * Braces closed on their line that are not a quantity (`{1 sachet de 7,5 g}`),
 * kept as written: the compiler warns (INVALID_QUANTITY) and the rest of the
 * recipe compiles (#385). Unclosed braces stay a parse error: they hold no
 * text to keep, only a missing `}`.
 */
function unreadQuantity(braces: ohm.Node): TextQuantityAST | null {
	const raw = braces.sourceString;
	if (!raw.endsWith("}")) return null;
	return {
		type: ASTNodeType.TextQuantity,
		value: clean(raw.slice(1, -1)),
		loc: { start: braces.source.startIdx, end: braces.source.endIdx },
	};
}

/** A ratio written with its slash glued to both numbers: `{1/100g @&flour}`. */
const GLUED_RATIO = /^\{\s*\d+\/\d+\s*\p{L}*\s*(@&|&)/u;

/** The one shape of every "{...}" error: what is wrong, then what was expected. */
function throwBracesError(
	problem: string,
	expectation: string,
	expected: string,
	offset: number,
): never {
	throw new GramParseError(
		`Gram Syntax Error: ${problem}. Expected ${expectation}.`,
		offset,
		expected,
	);
}

/**
 * Raises the readable error for a target state with nothing in its braces
 * (`={}`, `={ }`) or none closed on its line (`={ribbon stage`).
 */
function throwMalformedCheckpoint(raw: string, offset: number): never {
	const example = "={ribbon stage}";
	const problem = raw.endsWith("}")
		? `Empty target state '${raw}'`
		: `Unclosed target state '${raw}' (missing '}')`;
	throwBracesError(
		problem,
		`the state that ends the step, e.g. ${example}`,
		`a target state in braces, e.g. ${example}`,
		offset,
	);
}

const RETRO_PLANNING_NUMBER_UNIT = /^(-)?\s*(\d+(?:[.,]\d+)?)\s*(\p{L}+)$/u;
const RETRO_PLANNING_NUMBER_ONLY = /^(-)?\s*(\d+(?:[.,]\d+)?)\s*$/;

/**
 * Mechanically extracts sign/value/unit from a raw `~{...}` retro-planning
 * capture, without judging whether the unit itself is valid — that requires
 * the i18n time dictionaries, which live downstream in kitchen. `value`/`unit`
 * are null when the text doesn't even look like a signed number (free text).
 */
const parseRetroPlanning = (raw: string): RetroPlanningAST => {
	const numberUnit = raw.match(RETRO_PLANNING_NUMBER_UNIT);
	if (numberUnit) {
		return {
			raw,
			sign: numberUnit[1] ? -1 : 1,
			value: readDecimal(numberUnit[2] ?? ""),
			unit: numberUnit[3] ?? null,
		};
	}

	const numberOnly = raw.match(RETRO_PLANNING_NUMBER_ONLY);
	if (numberOnly) {
		return {
			raw,
			sign: numberOnly[1] ? -1 : 1,
			value: readDecimal(numberOnly[2] ?? ""),
			unit: null,
		};
	}

	return { raw, sign: 1, value: null, unit: null };
};

// biome-ignore lint/suspicious/noExplicitAny: `node` is an Ohm CST node whose `toAST()` is added dynamically by semantics.addOperation below, not part of ohm-js's static Node type.
const getOpt = (node: any) =>
	node.children.length > 0 ? node.children[0].toAST() : null;

/**
 * `{ invalidNumber }` when a number was written but has no value (a fraction
 * over zero, `1/0`), so the compiler can say why the element lost it;
 * nothing otherwise, which keeps the AST of every valid quantity unchanged.
 */
const refusedNumber = (
	node: { sourceString: string },
	value: unknown,
): { invalidNumber?: string } =>
	value == null && node.sourceString.trim()
		? { invalidNumber: node.sourceString.trim() }
		: {};

/** One side of a ratio from its number and unit nodes (`ratioTerm`, `ratioDenominator_amount`). */
// biome-ignore lint/suspicious/noExplicitAny: Ohm CST nodes, see `getOpt`.
const ratioTermOf = (val: any, unit: any): RatioTermAST => {
	const value = val.toAST() as QuantityValueAST | null;
	return { value, unit: getOpt(unit), ...refusedNumber(val, value) };
};

/**
 * The one builder of a ratio's AST, for an ingredient's braces as for a
 * timer's: `targetRef` is the `@&name` / `&name` node, `durationRaw` the
 * timer's numerator as written.
 */
const buildRatioAST = (
	numerator: RatioTermAST,
	denominator: RatioTermAST | null,
	// biome-ignore lint/suspicious/noExplicitAny: Ohm CST node, see `getOpt`.
	targetRef: any,
	raw: string,
	loc: { start: number; end: number },
	durationRaw?: string,
): RatioQuantityAST => {
	const [marker, , name] = targetRef.children;
	return {
		type: ASTNodeType.RatioQuantity,
		numerator,
		denominator: denominator ?? { value: null, unit: null },
		...(durationRaw !== undefined ? { durationRaw } : {}),
		target: cleanName(name.sourceString),
		referenceType: marker.sourceString === "&" ? "variable" : "ingredient",
		raw: clean(raw),
		loc,
	};
};

// The number/fraction layer lives in ./numbers.ts (audit 2026-07-22, parser
// finding P3), imported (not re-exported) here — it's an internal
// implementation detail of the grammar actions below, not part of this
// package's public surface, and stays independently testable in isolation.
import {
	parseNumber,
	readDecimal,
	unicodeFractionValue,
	makeMixedFraction,
	makeRange,
	negateNumber,
} from "./numbers";

// Frontmatter looks like YAML, so its quotes read as YAML's do: inside single
// quotes `''` is an apostrophe (`'baker''s'`), inside double quotes `\"` and
// `\\` are a quote and a backslash. Only these escapes: the grammar takes flat
// `key: value` lines, and a whole YAML parser would bring its implicit typing
// (`no` read as false, `1.10` as 1.1) for nothing it could read.
const unquote = (s: string): string => {
	if (s.length < 2 || s[0] !== s[s.length - 1]) return s;
	if (s[0] === "'") return s.slice(1, -1).replaceAll("''", "'");
	if (s[0] === '"') return s.slice(1, -1).replace(/\\(["\\])/g, "$1");
	return s;
};

// Splits an inline list on the commas outside quotes: `['salt, pepper', 'x']`
// has two items. A quote opens only at the start of an item, so `baker's`
// unquoted stays one word; an unclosed quote falls back to every comma.
const splitList = (inner: string): string[] => {
	const items: string[] = [];
	let current = "";
	let quote: string | null = null;
	for (let i = 0; i < inner.length; i++) {
		const c = inner[i] as string;
		if (quote) {
			current += c;
			if (quote === '"' && c === "\\" && i + 1 < inner.length) {
				current += inner[++i];
			} else if (c === quote) {
				if (quote === "'" && inner[i + 1] === "'") current += inner[++i];
				else quote = null;
			}
		} else if (c === ",") {
			items.push(current);
			current = "";
		} else {
			if ((c === "'" || c === '"') && current.trim() === "") quote = c;
			current += c;
		}
	}
	if (quote) return inner.split(",");
	items.push(current);
	return items;
};

// A flow mapping or a nested list (`{ a: 1 }`, `[{ a: 1, b: 2 }]`, `[[a]]`)
// is no flat value: cut at its commas it gave fragments of the structure
// with no warning (#453). Kept whole as written, reported as `nested-value`.
const isNestedValue = (val: string): boolean => {
	if (val.startsWith("{")) return true;
	if (!(val.startsWith("[") && val.endsWith("]"))) return false;
	const inner = val.slice(1, -1).trim();
	return inner !== "" && splitList(inner).some((s) => /^[[{]/.test(s.trim()));
};

const parseFrontmatterValue = (val: string): string | string[] => {
	val = val.trim();
	if (val.startsWith("[") && val.endsWith("]")) {
		const inner = val.slice(1, -1).trim();
		return inner ? splitList(inner).map((s) => unquote(s.trim())) : [];
	}
	return unquote(val);
};

// What a frontmatter line the grammar does not read as `key: value` holds.
// Shape only, never words (decisions, #529).
const unreadLineKind = (line: string): UnreadFrontmatterKind => {
	if (/^[ \t]/.test(line)) return "indented";
	if (line.startsWith("#")) return "comment";
	if (/^[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]*)+[ \t]*:/u.test(line))
		return "dotted-key";
	return "not-key-value";
};

interface FrontmatterResult {
	meta: Meta;
	unread: UnreadFrontmatter[];
	comments: CommentAST[];
}

type FrontmatterLineResult =
	| { meta: Meta; nested?: Location }
	| { unread: UnreadFrontmatter }
	| null;

// ----------------------------------------------------------------------------
// SEMANTICS
// ----------------------------------------------------------------------------

// Intermediate shapes returned by grammar actions that never become an
// exported AST node in their own right (`header`/`headerExtension_*` just
// feed `Section`'s own fields) — typed here instead of `any` so the actions
// below get real return-type checking without an `as SectionAST`-style cast
// papering over a shape mismatch (audit 2026-07-22, parser finding I3).
interface HeaderExtensionResult {
	retroPlanning: RetroPlanningAST | null;
	intermediateDecl: IntermediateDecl | null;
}
interface HeaderResult extends HeaderExtensionResult {
	title: string;
}

const semantics = grammar.createSemantics();

// `unknown`: each action keeps its own return type. Inferred, the operation
// type was `any` only because the old `Frontmatter` action returned `any`.
semantics.addOperation<unknown>("toAST", {
	// --- Structure ---

	Recipe(_bom, frontmatter, useBlock, content, _trailingBlankLines): RecipeAST {
		const front = getOpt(frontmatter) as FrontmatterResult | null;
		const meta = front?.meta ?? {};

		const imports = (getOpt(useBlock) || []) as ImportDecl[];
		const children = (getOpt(content) || []) as RecipeAST["children"];
		return {
			type: ASTNodeType.Recipe,
			meta,
			...(front?.unread.length ? { unreadFrontmatter: front.unread } : {}),
			imports,
			// The `//` comments written before the frontmatter come first, as
			// they do in the source (#400).
			children: front?.comments.length
				? [...front.comments, ...children]
				: children,
		};
	},

	frontmatter(lead, _open, _nl1, lines, _close, _end): FrontmatterResult {
		const comments = lead.children
			.map((c) => c.toAST())
			.filter((c): c is CommentAST => c !== null);
		const meta: Meta = {};
		const unread: UnreadFrontmatter[] = [];
		// A blank line ends a run: two runs of `#` lines around a blank are
		// two warnings, each on its own lines.
		let previousWasUnread = false;
		for (const line of lines.children) {
			const result = line.toAST() as FrontmatterLineResult;
			if (result && "unread" in result) {
				const last = unread[unread.length - 1];
				if (previousWasUnread && last && last.kind === result.unread.kind) {
					last.loc = { start: last.loc.start, end: result.unread.loc.end };
				} else {
					unread.push(result.unread);
				}
				previousWasUnread = true;
				continue;
			}
			previousWasUnread = false;
			if (result) {
				// One key at a time, as before: `Object.assign` keeps the
				// `__proto__` key inert (grammar-edge-cases, P-005).
				Object.assign(meta, result.meta);
				if (result.nested) {
					unread.push({ kind: "nested-value", loc: result.nested });
				}
			}
		}
		return { meta, unread, comments };
	},

	frontmatterLead_blank(_sp, _nl): null {
		return null;
	},
	frontmatterLead_comment(_sp, comment, _nl): CommentAST {
		return comment.toAST() as CommentAST;
	},

	frontmatterLine_blank(_sp, _nl): FrontmatterLineResult {
		return null;
	},
	frontmatterLine_keyValue(
		key,
		_sp1,
		_colon,
		_sp2,
		value,
		_nl,
	): FrontmatterLineResult {
		const raw = value.sourceString;
		const trimmed = raw.trim();
		const nested = isNestedValue(trimmed);
		const start = value.source.startIdx + (raw.length - raw.trimStart().length);
		return {
			meta: {
				[key.sourceString]: nested ? trimmed : parseFrontmatterValue(raw),
			},
			...(nested ? { nested: { start, end: start + trimmed.length } } : {}),
		};
	},
	frontmatterLine_unread(value, _nl): FrontmatterLineResult {
		const raw = value.sourceString;
		return {
			unread: {
				kind: unreadLineKind(raw),
				loc: {
					start: value.source.startIdx,
					end: value.source.startIdx + raw.replace(/\r$/, "").length,
				},
			},
		};
	},

	Content_explicit(_nls1, blocks, _nls2, sections): RecipeAST["children"] {
		return [
			...(blocks.children.map((c) => c.toAST()) as RecipeAST["children"]),
			...(sections.children.map((s) => s.toAST()) as SectionAST[]),
		];
	},

	Content_implicit(_nls, blocks): RecipeAST["children"] {
		return blocks.children.map((b) => b.toAST()) as RecipeAST["children"];
	},

	Section(header, blocks): SectionAST {
		const h = header.toAST() as HeaderResult;
		return {
			type: ASTNodeType.Section,
			title: h.title,
			retroPlanning: h.retroPlanning,
			intermediateDecl: h.intermediateDecl,
			children: blocks.children.map((b) => b.toAST()) as SectionAST["children"],
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	header_trailing(_1, _2, _title, extension, _sp, trailing, _end): never {
		const text = trailing.sourceString.trimEnd();
		// `->&rhubarbe laquée`: the bare form keeps one word, so the next word
		// lands here. Point at the braces rather than at the leftover text.
		const bareDecl = extension.sourceString.trimEnd().match(/->&([^\s{}]+)$/);
		const nextWords = (text.split("~{")[0] ?? "").trim();
		if (bareDecl && /^[\p{L}\p{N}]/u.test(nextWords)) {
			const example = `->&${bareDecl[1]} ${nextWords}{}`;
			throw new GramParseError(
				`Gram Syntax Error: Intermediate name '${bareDecl[1]} ${nextWords}' in a section header has several words and must end with braces, e.g. ${example}.`,
				extension.source.startIdx + (bareDecl.index ?? 0),
				`a multi-word intermediate name ending with braces, e.g. ${example}`,
			);
		}
		throw new GramParseError(
			`Gram Syntax Error: Unexpected text '${text}' in a section header. A header ends with its anchor '~{...}' and its intermediate '->&name', with nothing after them.`,
			trailing.source.startIdx,
			"the end of the section header",
		);
	},

	header_empty(_1, _2, _3): HeaderResult {
		return { title: "", retroPlanning: null, intermediateDecl: null };
	},

	header_ok(_1, _2, title, extension, _3, _4): HeaderResult {
		let retroPlanning = null;
		let intermediateDecl = null;

		const ext = getOpt(extension);
		if (ext) {
			retroPlanning = ext.retroPlanning;
			intermediateDecl = ext.intermediateDecl;
		}

		return {
			title: clean(title.sourceString).replace(/^##\s*/, ""),
			retroPlanning,
			intermediateDecl,
		};
	},

	headerExtension_retro(retro, _sp, decl): HeaderExtensionResult {
		const intermediate = getOpt(decl);
		return { retroPlanning: retro.toAST(), intermediateDecl: intermediate };
	},

	headerExtension_decl(decl, _sp, retro): HeaderExtensionResult {
		return {
			retroPlanning: getOpt(retro),
			intermediateDecl: decl.toAST(),
		};
	},

	retroPlanning(_1, content, _2): RetroPlanningAST {
		return {
			...parseRetroPlanning(clean(content.sourceString)),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	// --- Module imports ---

	UseBlock(_nls0, first, _nlsRest, rest): ImportDecl[] {
		const firstDecl = first.toAST() as ImportDecl;
		const restDecls = rest.children
			.map((c) => c.toAST())
			.filter((d): d is ImportDecl => d !== null);
		return [firstDecl, ...restDecls];
	},

	// Discarded on purpose: a comment between two `@use` directives must not
	// break the block (see grammar.ohm), but the AST has nowhere principled to
	// put it -- `imports` only ever holds resolved `ImportDecl`s.
	useComment(_comment, _nl): null {
		return null;
	},

	useDirective(
		_at,
		_sp1,
		spec,
		_sp2,
		_as,
		_sp3,
		binds,
		_sp4,
		retroOpt,
		_sp5,
		_term,
	): ImportDecl {
		return {
			type: ASTNodeType.ImportDecl,
			specifier: spec.toAST() as string,
			bindings: binds.toAST() as ImportBinding[],
			retroPlanning:
				retroOpt.children.length > 0
					? (retroOpt.children[0]!.toAST() as RetroPlanningAST)
					: null,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	moduleSpecifier(_lq, chars, _rq): string {
		return chars.sourceString;
	},

	bindings_named(_lb, _s1, first, more, _s2, _rb): ImportBinding[] {
		return [
			first.toAST() as ImportBinding,
			...(more.children.map((c) => c.toAST()) as ImportBinding[]),
		];
	},

	bindings_default(b): ImportBinding[] {
		const binding = b.toAST() as ImportBinding;
		return [{ ...binding, exported: "default" }];
	},

	moreBindings(_s1, _comma, _s2, b): ImportBinding {
		return b.toAST();
	},

	binding(_amp, name, _sp1, _as, _sp2, _amp2, aliasIter): ImportBinding {
		const exported = name.toAST() as string;
		const local =
			aliasIter.children.length > 0
				? (aliasIter.children[0]!.toAST() as string)
				: exported;
		return {
			exported,
			local,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	bindingName_bare(name): string {
		return cleanName(name.sourceString);
	},

	bindingName_full(name, _braces): string {
		return cleanName(name.sourceString);
	},

	invalidUseDirective(_at, _sp, _q) {
		throw new GramParseError(
			"Gram Syntax Error: '@use' directives must appear right after the frontmatter (or at the top of the document), before the first step.",
			this.source.startIdx,
			"'@use \"...\" as &name' at the top of the document, before any step",
		);
	},

	// --- Blocks & Steps ---

	Block_comment(comment, _nls): SectionAST["children"][number] {
		return comment.toAST();
	},
	Block_step(child): SectionAST["children"][number] {
		return child.toAST();
	},

	step(actionNode, line1, _nls, lines, _term): StepAST {
		const action = getOpt(actionNode);

		const content: unknown[] = [line1.toAST()];
		lines.children.forEach((l) => {
			content.push([{ type: ASTNodeType.Text, value: " " }]);
			content.push(l.toAST());
		});

		// Flatten the array to unify text/ingredients flow
		const flatContent = content
			.flat()
			.filter((c) => c !== null) as StepAST["children"];

		return {
			type: ASTNodeType.Step,
			action,
			children: flatContent,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	startAction(_lb, txt, _rb, _sp): string {
		return clean(txt.sourceString);
	},

	line(items): StepAST["children"] {
		const nodes = items.children.map((i) => i.toAST()) as StepAST["children"];
		return trimLineEnd(nodes);
	},
	stepContent(child): StepAST["children"][number] {
		return child.toAST();
	},
	invalidComposite(_s1, _lt, _s2, _at, name) {
		throw new GramParseError(
			`Gram Syntax Error: spaces are not allowed around '<' for composite ingredients. Did you mean '<@${name.sourceString}'?`,
			this.source.startIdx,
			"'<@' with no surrounding spaces",
		);
	},

	invalidAlternativeBar(_bar) {
		throw new GramParseError(
			`Gram Syntax Error: '|' is only valid between alternative ingredients/cookware (e.g. @salt|@pepper). If you meant to separate two options, make sure each uses a single-word name or wraps a multi-word name in {} (e.g. @egg substitute{}|@tofu{}).`,
			this.source.startIdx,
			"'|' between two complete @ingredient or #cookware alternatives",
		);
	},

	intermediateDecl_bare(_1, name): IntermediateDecl {
		return {
			type: ASTNodeType.IntermediateDecl,
			name: cleanName(name.sourceString),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	intermediateDecl_full(_1, name, _2): IntermediateDecl {
		return {
			type: ASTNodeType.IntermediateDecl,
			name: cleanName(name.sourceString),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	// --- Text & Primitives ---

	text(spaces, chars): TextAST {
		const val = spaces.sourceString + chars.sourceString;
		return {
			type: ASTNodeType.Text,
			value: val,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	fallback(c): TextAST {
		return {
			type: ASTNodeType.Text,
			value: c.sourceString,
			fallback: true,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	nl(_break): null {
		return null;
	},
	ws(s): TextAST {
		return { type: ASTNodeType.Text, value: s.sourceString };
	},

	// --- Ingredients ---

	Ingredient(child): IngredientAST | AlternativeAST {
		return child.toAST();
	},

	Alternative(first, _bars, rest): AlternativeAST {
		const options = [first.toAST(), ...rest.children.map((c) => c.toAST())];
		return {
			type: ASTNodeType.Alternative,
			options,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	simpleIngredient_full(
		_at,
		_mods,
		_name,
		_alias,
		_qty,
		_prep,
		_comp,
	): IngredientAST {
		// Grammar-guaranteed: `modifier = "?" | "-" | "*" | "&" | "="` (grammar.ohm)
		// is the only production feeding this array, so every sourceString here
		// is one of Modifier's 5 literal sigils.
		let modifiers = _mods.children.map((m) => m.sourceString) as Modifier[];
		const qtyAST = _qty.toAST();

		// A ratio keeps its `=` among the modifiers: it always follows its
		// target, so the compiler refuses the pair instead of dropping it.
		if (modifiers.includes("=") && qtyAST?.type !== ASTNodeType.RatioQuantity) {
			if (
				qtyAST &&
				(qtyAST.type === ASTNodeType.Quantity ||
					qtyAST.type === ASTNodeType.CompoundQuantity)
			) {
				qtyAST.fixed = true;
			}
			modifiers = modifiers.filter((m) => m !== "=");
		}

		return {
			type: ASTNodeType.Ingredient,
			name: cleanName(_name.sourceString),
			modifiers,
			quantity: qtyAST,
			alias: getOpt(_alias),
			preparation: getOpt(_prep),
			composite: getOpt(_comp),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	simpleIngredient_malformed(
		_at,
		_mods,
		name,
		_alias,
		braces,
		_prep,
		_comp,
	): IngredientAST {
		const quantity = unreadQuantity(braces);
		if (!quantity)
			throwMalformedQuantity(
				"ingredient",
				cleanName(name.sourceString),
				braces,
				"{200 g} or {1/2 c.à.s}",
			);
		// `=` only fixes a quantity Gram reads; a text one is never scaled.
		const modifiers = _mods.children
			.map((m) => m.sourceString)
			.filter((m) => m !== "=") as Modifier[];
		return {
			type: ASTNodeType.Ingredient,
			name: cleanName(name.sourceString),
			modifiers,
			quantity,
			alias: getOpt(_alias),
			preparation: getOpt(_prep),
			composite: getOpt(_comp),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	simpleIngredient_bare(
		_at,
		_mods,
		_name,
		_alias,
		_prep,
		_comp,
	): IngredientAST {
		const modifiers = _mods.children
			.map((m) => m.sourceString)
			.filter((m) => m !== "=") as Modifier[];
		return {
			type: ASTNodeType.Ingredient,
			name: cleanName(_name.sourceString),
			modifiers,
			quantity: null,
			alias: getOpt(_alias),
			preparation: getOpt(_prep),
			composite: getOpt(_comp),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	// `_mods` is parsed but deliberately unused: CompositeAST carries no
	// modifiers, and none of the five are meaningful on a parent. "&" ("already
	// introduced") is redundant because the shopping list's MAX rule already
	// collapses repeat draws from one parent into a single purchase. Accepting
	// them here is what keeps the parent *name* clean -- see the grammar note.
	composite_full(_ltat, _mods, name, _qty, _prep): CompositeAST {
		return {
			type: ASTNodeType.Composite,
			parent: cleanName(name.sourceString),
			quantity: _qty.toAST(),
			preparation: getOpt(_prep),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	composite_malformed(_ltat, _mods, name, braces, _prep): CompositeAST {
		const unread = unreadQuantity(braces);
		if (!unread)
			throwMalformedQuantity(
				"composite parent",
				cleanName(name.sourceString),
				braces,
				"{200 g}",
			);
		return {
			type: ASTNodeType.Composite,
			parent: cleanName(name.sourceString),
			quantity: null,
			preparation: getOpt(_prep),
			unreadQuantity: unread,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	composite_bare(_ltat, _mods, name, _prep): CompositeAST {
		return {
			type: ASTNodeType.Composite,
			parent: cleanName(name.sourceString),
			quantity: null,
			preparation: getOpt(_prep),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	alias(_colon, name): string {
		return cleanName(name.sourceString);
	},
	preparation(_lp, text, _rp): string {
		return clean(text.sourceString);
	},
	unit(name): string {
		return clean(name.sourceString);
	},

	ingredientQuantity(
		_lb,
		_s1,
		content,
		_s3,
		_rb,
	): RelativeQuantityAST | QuantityAST {
		return content.toAST();
	},

	ingredientAmount(
		_lb,
		_s1,
		content,
		_s3,
		_rb,
	):
		| RelativeQuantityAST
		| RatioQuantityAST
		| QuantityAST
		| CompoundQuantityAST {
		return content.toAST();
	},

	closedQuantity(quantity, _s, _rb): QuantityAST {
		return quantity.toAST();
	},

	// `-` sets `minus` on the term after it; `+` leaves the term as it is.
	compoundQuantity(first, _s1, ops, _s2, rest): CompoundQuantityAST {
		const terms: QuantityTermAST[] = [first.toAST()];
		// Read once: ohm rebuilds `children` on every access, and reading it
		// per term made a sum of n terms cost n².
		const opNodes = ops.children;
		rest.children.forEach((node, i) => {
			const term = node.toAST() as QuantityTermAST;
			const minus = opNodes[i]?.sourceString === "-";
			terms.push(minus ? { minus: true, ...term } : term);
		});
		return {
			type: ASTNodeType.CompoundQuantity,
			terms,
			fixed: false, // set by the element's `=` modifier
			raw: this.sourceString,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	quantityTerm(val, _s, unit): QuantityTermAST {
		const value = val.toAST();
		return {
			value,
			unit: getOpt(unit),
			...refusedNumber(val, value),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	relativeQuantity(
		val,
		_s1,
		_pct,
		_s2,
		marker,
		_s3,
		name,
	): RelativeQuantityAST {
		const value = val.toAST() as QuantityValueAST | null;
		return {
			type: ASTNodeType.RelativeQuantity,
			// The grammar's number, not `parseFloat` of its text, which stops at
			// a decimal comma: `{12,5% &dough}` must not become 12%. A fraction
			// over zero has no value (`parseNumber`): its text is read as before,
			// and `invalidNumber` lets the compiler say so.
			percent: value?.value ?? readDecimal(val.sourceString),
			text: val.sourceString,
			target: cleanName(name.sourceString),
			referenceType: marker.sourceString === "&" ? "variable" : "ingredient",
			...refusedNumber(val, value),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	ratioQuantity(numerator, _s1, _slash, _s2, denominator, _s3, targetRef) {
		return buildRatioAST(
			numerator.toAST(),
			getOpt(denominator),
			targetRef,
			this.sourceString,
			{ start: this.source.startIdx, end: this.source.endIdx },
		);
	},

	ratioTerm(val, _s, unit): RatioTermAST {
		return ratioTermOf(val, unit);
	},

	ratioDenominator_amount(val, _s, unit): RatioTermAST {
		return ratioTermOf(val, unit);
	},

	ratioDenominator_unit(unit): RatioTermAST {
		return { value: null, unit: unit.toAST() };
	},

	absoluteQuantity(val, _s2, unit, _sUnit): QuantityAST {
		const value = getOpt(val);
		return {
			type: ASTNodeType.Quantity,
			value,
			unit: getOpt(unit),
			fixed: false, // In v1, fixed is a modifier on the element, not the quantity
			...refusedNumber(val, value),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	temperatureQuantity(
		_lb,
		_s1,
		content,
		_s3,
		_rb,
	): RelativeQuantityAST | QuantityAST {
		return content.toAST();
	},

	// Same shape as `absoluteQuantity`: a positive temperature keeps its AST.
	temperatureAmount(val, _s2, unit, _sUnit): QuantityAST {
		const value = getOpt(val);
		return {
			type: ASTNodeType.Quantity,
			value,
			unit: getOpt(unit),
			fixed: false,
			...refusedNumber(val, value),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	signedNumber(sign, num): QuantityValueAST | null {
		const value = num.toAST() as QuantityValueAST | null;
		if (!value || sign.children.length === 0) return value;
		return negateNumber(value, this.sourceString);
	},

	signedRange(n1, _s1, _, _s2, n2): QuantityValueAST | null {
		const min = n1.toAST() as QuantityValueAST;
		const max = n2.toAST() as QuantityValueAST;
		return makeRange(min, max, this.sourceString);
	},

	cookwareQuantity(_lb, _s1, val, _s2, _rb): QuantityAST {
		const value = getOpt(val);
		return {
			type: ASTNodeType.Quantity,
			value,
			unit: null,
			fixed: false,
			...refusedNumber(val, value),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	textQuantity(_lb, _s1, content, _s2, _rb): TextQuantityAST {
		return {
			type: ASTNodeType.TextQuantity,
			value: clean(content.sourceString),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	number(child): QuantityValueAST | null {
		return child.toAST();
	},

	plainNumber(_1, _2, _3, _4, _5): QuantityValueAST | null {
		return parseNumber(this.sourceString);
	},

	mixedFraction(whole, _sp, num, _slash, den): QuantityValueAST | null {
		const w = parseInt(whole.sourceString, 10);
		const n = parseInt(num.sourceString, 10);
		const d = parseInt(den.sourceString, 10);
		// Over zero it has no value, like `1/0` (`parseNumber`).
		if (d === 0) return null;
		return makeMixedFraction(w, n, d, this.sourceString);
	},

	unicodeFraction_mixed(whole, frac): QuantityValueAST {
		const w = parseInt(whole.sourceString, 10);
		const [n, d] = unicodeFractionValue(frac.sourceString);
		return makeMixedFraction(w, n, d, this.sourceString);
	},

	unicodeFraction_bare(frac): QuantityValueAST {
		const [n, d] = unicodeFractionValue(frac.sourceString);
		return makeMixedFraction(0, n, d, this.sourceString);
	},

	range(n1, _s1, _, _s2, n2): QuantityValueAST | null {
		const min = n1.toAST() as QuantityValueAST;
		const max = n2.toAST() as QuantityValueAST;
		return makeRange(min, max, this.sourceString);
	},

	// --- Cookware ---

	CookwareAlternative(first, _bars, rest): AlternativeAST {
		return {
			type: ASTNodeType.Alternative,
			options: [first.toAST(), ...rest.children.map((c) => c.toAST())],
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	simpleCookware_full(_hash, mods, name, alias, qty, prep): CookwareAST {
		let modifiers = mods.children.map((c) => c.sourceString);
		const qtyAST = qty.toAST();

		if (modifiers.includes("=")) {
			if (qtyAST && qtyAST.type === ASTNodeType.Quantity) {
				qtyAST.fixed = true;
			}
			modifiers = modifiers.filter((m) => m !== "=");
		}

		return {
			type: ASTNodeType.Cookware,
			name: cleanName(name.sourceString),
			modifiers,
			alias: getOpt(alias),
			quantity: qtyAST, // Mandatory
			preparation: getOpt(prep),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	simpleCookware_malformed(
		_hash,
		mods,
		name,
		alias,
		braces,
		prep,
	): CookwareAST {
		const cookware = cleanName(name.sourceString);
		const unread = unreadQuantity(braces);
		if (!unread)
			throwMalformedQuantity(
				"cookware",
				cookware,
				braces,
				"{2}",
				"a number only, with no unit (cookware quantities take no unit)",
			);
		const modifiers = mods.children
			.map((c) => c.sourceString)
			.filter((m) => m !== "=");
		return {
			type: ASTNodeType.Cookware,
			name: cookware,
			modifiers,
			alias: getOpt(alias),
			// Read with no count, as `#pot` alone (simpleCookware_bare).
			quantity: {
				type: ASTNodeType.Quantity,
				fixed: false,
				loc: { start: this.source.startIdx, end: this.source.endIdx },
			},
			preparation: getOpt(prep),
			unreadQuantity: unread,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	simpleCookware_bare(_hash, mods, name, alias, prep): CookwareAST {
		const modifiers = mods.children
			.map((c) => c.sourceString)
			.filter((m) => m !== "=");
		return {
			type: ASTNodeType.Cookware,
			name: cleanName(name.sourceString),
			modifiers,
			alias: getOpt(alias),
			quantity: {
				type: ASTNodeType.Quantity,
				fixed: false,
				loc: { start: this.source.startIdx, end: this.source.endIdx },
			},
			preparation: getOpt(prep),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	// --- Other Elements ---

	reference_full(_amp, _name, _qty): ReferenceAST {
		return {
			type: ASTNodeType.Reference,
			name: cleanName(_name.sourceString),
			quantity: _qty.toAST(),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	reference_malformed(_amp, name, braces): ReferenceAST {
		const quantity = unreadQuantity(braces);
		if (!quantity)
			throwMalformedQuantity(
				"reference",
				cleanName(name.sourceString),
				braces,
				"{200 g}",
			);
		return {
			type: ASTNodeType.Reference,
			name: cleanName(name.sourceString),
			quantity,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	reference_bare(_amp, _name): ReferenceAST {
		return {
			type: ASTNodeType.Reference,
			name: cleanName(_name.sourceString),
			quantity: null,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	Timer_malformed(_tilde, _passive, name, braces) {
		const child = name.children[0];
		throwMalformedQuantity(
			"timer",
			child ? cleanName(child.sourceString) : "",
			braces,
			"{10 min}",
		);
	},

	Timer_full(_1, passiveMod, name, qty): TimerAST {
		const child = name.children[0];
		const n = child ? cleanName(child.sourceString) : null;
		return {
			type: ASTNodeType.Timer,
			name: n,
			raw: clean(qty.sourceString.slice(1, -1)),
			quantity: qty.toAST(),
			isPassive: passiveMod.children.length > 0,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	Timer_ratio(_1, passiveMod, name, ratio): TimerAST {
		const child = name.children[0];
		return {
			type: ASTNodeType.Timer,
			name: child ? cleanName(child.sourceString) : null,
			raw: clean(ratio.sourceString.slice(1, -1)),
			quantity: ratio.toAST(),
			isPassive: passiveMod.children.length > 0,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	timerRatio(
		_lb,
		_s1,
		duration,
		_s2,
		_slash,
		_s3,
		denominator,
		_s4,
		targetRef,
		_s5,
		_rb,
	): RatioQuantityAST {
		const start = duration.source.startIdx;
		const end = targetRef.source.endIdx;
		return buildRatioAST(
			{ value: null, unit: null },
			getOpt(denominator),
			targetRef,
			this.source.sourceString.slice(start, end),
			{ start, end },
			clean(duration.sourceString),
		);
	},

	Timer_text(_1, passiveMod, name, text): TimerAST {
		const child = name.children[0];
		const n = child ? cleanName(child.sourceString) : null;
		const raw = clean(text.sourceString.slice(1, -1));
		return {
			type: ASTNodeType.Timer,
			name: n,
			raw,
			quantity: {
				type: ASTNodeType.TextQuantity,
				value: raw,
				loc: { start: text.source.startIdx, end: text.source.endIdx },
			},
			isPassive: passiveMod.children.length > 0,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	checkpoint_full(_open, state, _close, noteNode): CheckpointAST {
		const s = clean(state.sourceString);
		if (!s)
			throwMalformedCheckpoint(
				`={${state.sourceString}}`,
				this.source.startIdx,
			);
		// Omitted when absent or empty (`={ribbon}()`), as on a temperature.
		const note = getOpt(noteNode);
		return {
			type: ASTNodeType.Checkpoint,
			state: s,
			...(note ? { note } : {}),
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	checkpoint_malformed(_eq, braces) {
		throwMalformedCheckpoint(`=${braces.sourceString}`, this.source.startIdx);
	},

	temperature(_1, name, qty, noteNode): TemperatureAST {
		const child = name.children[0];
		// `|| null`: the rule is lexical, so `^ {180°C}` reads a name of one
		// space, which the syntactic rule used to skip.
		const n = (child && cleanName(child.sourceString)) || null;
		const qAST = qty.toAST();
		// Omitted when absent or empty (`^{160°C}()`), so a temperature
		// without a note keeps the AST it had before 1.5.0.
		const note = getOpt(noteNode);
		const base = {
			type: ASTNodeType.Temperature as const,
			name: n,
			loc: { start: this.source.startIdx, end: this.source.endIdx },
			...(note ? { note } : {}),
		};

		if (qAST.type === ASTNodeType.TextQuantity) {
			return { ...base, text: qAST.value };
		}
		if (qAST.type === ASTNodeType.Quantity && !qAST.value) {
			return {
				...base,
				text: qAST.unit || "",
				...(qAST.invalidNumber ? { invalidNumber: qAST.invalidNumber } : {}),
			};
		}
		return {
			...base,
			value: qAST.value || null,
			unit: qAST.unit || null,
		};
	},

	Comment(_1, text): CommentAST {
		return {
			type: ASTNodeType.Comment,
			value: text.sourceString,
			kind: "line",
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},
	CommentBlock(_1, text, _2): CommentAST {
		return {
			type: ASTNodeType.Comment,
			// The one element that may span lines: every line break reads as
			// LF, the one the formatter writes (#216).
			value: text.sourceString.replace(/\r\n?/g, "\n"),
			kind: "block",
			loc: { start: this.source.startIdx, end: this.source.endIdx },
		};
	},

	_terminal(): null {
		return null;
	},
});

// ----------------------------------------------------------------------------
// EXPORTS
// ----------------------------------------------------------------------------

export function getAST(input: string): RecipeAST {
	const match = grammar.match(input);
	if (match.failed()) {
		throw new GramParseError(
			match.message,
			match.getRightmostFailurePosition(),
			match.getExpectedText(),
		);
	}
	return semantics(match).toAST();
}
