import { hasChanges } from "@gram-lang/format";
import {
	allDiagnosticInfo,
	type LintDiagnostic,
	type TextPatch,
} from "@gram-lang/modules/lint";
import {
	type CompilationResult,
	mentionCopies,
	normalizeTemperatureUnit,
	type ProcessedSection,
	type ProcessedTemperature,
	toCelsius,
} from "@gram-lang/kitchen";
import { GramParseError } from "@gram-lang/parser";
import {
	firstDifference,
	MEANING_REPAIRS,
	normalize,
	pathShape,
} from "./normalize";
import { type Outcome, Prepared, SERVE_AT } from "./prepared";
import { signatureOf } from "./signature";

export interface Violation {
	invariant: string;
	message: string;
	signature: string;
	stack?: string;
}

export interface Invariant {
	id: string;
	/** Asynchronous only when a stage it reads is (`compose-memory-host`). */
	check(input: Prepared): Violation | null | Promise<Violation | null>;
}

function violation(
	invariant: string,
	message: string,
	error?: unknown,
): Violation {
	return {
		invariant,
		message,
		signature: signatureOf(invariant, message, error),
		...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
	};
}

function describe(error: unknown): string {
	return error instanceof Error
		? `${error.name}: ${error.message}`
		: String(error);
}

// JSON with its keys sorted: two copies match whatever their field order.
function canonical(value: unknown): string {
	return JSON.stringify(value, (_key, v) =>
		v && typeof v === "object" && !Array.isArray(v)
			? Object.fromEntries(
					Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
				)
			: v,
	);
}

/** The first copy of a mention that differs from its section entry. */
function strayCopy(
	sections: readonly ProcessedSection[] | undefined,
): string | null {
	for (const section of sections ?? []) {
		for (const { usageId, copies } of mentionCopies(section)) {
			const [first, ...rest] = copies;
			const expected = canonical(first);
			if (rest.some((copy) => canonical(copy) !== expected))
				return `${first?.id ?? "?"} (usageId ${usageId})`;
		}
	}
	return null;
}

/** A stage that threw where it must not. */
function noThrow(
	id: string,
	outcome: Outcome<unknown> | null,
	stage: string,
): Violation | null {
	if (!outcome || outcome.ok) return null;
	return violation(
		id,
		`${stage} threw ${describe(outcome.error)}`,
		outcome.error,
	);
}

/**
 * Where a span of the source lands once `patches` (in text order, never
 * overlapping) are applied. Text inserted at the span's start goes before
 * it, at its end after it; a span edge inside a replaced range moves to the
 * start (or the end) of its replacement.
 */
export function mapSpan(
	patches: readonly TextPatch[],
	span: { start: number; end: number },
): { start: number; end: number } {
	const map = (offset: number, edge: "start" | "end") => {
		let delta = 0;
		for (const p of patches) {
			const grows = p.replacement.length - (p.end - p.start);
			const insertion = p.start === p.end;
			if (
				p.end < offset ||
				(p.end === offset && (edge === "start" || !insertion))
			)
				delta += grows;
			else if (p.start < offset)
				return edge === "start"
					? p.start + delta
					: p.start + delta + p.replacement.length;
		}
		return offset + delta;
	};
	return { start: map(span.start, "start"), end: map(span.end, "end") };
}

/**
 * Whether two spans share text. Strict: spans that only meet do not, and an
 * empty span overlaps another only strictly inside it (or at the same point
 * as another empty one), so a line that moves up to where a removed one
 * began is not the removed one coming back.
 */
function spansOverlap(
	a: { start: number; end: number },
	b: { start: number; end: number },
): boolean {
	const emptyA = a.start === a.end;
	const emptyB = b.start === b.end;
	if (emptyA && emptyB) return a.start === b.start;
	if (emptyA) return b.start < a.start && a.start < b.end;
	if (emptyB) return a.start < b.start && b.start < a.end;
	return a.start < b.end && b.start < a.end;
}

/** A diagnostic of the fixed text that is `fixed` coming back: same code, at its place. */
function comesBack(
	patches: readonly TextPatch[],
	fixed: LintDiagnostic,
	after: readonly LintDiagnostic[],
): boolean {
	const zone = fixed.loc ? mapSpan(patches, fixed.loc) : null;
	return after.some(
		(d) =>
			d.code === fixed.code &&
			(zone ? !!d.loc && spansOverlap(zone, d.loc) : !d.loc),
	);
}

/**
 * The time an input may take through parse + compile + format + lint, in ms. Wide on
 * purpose: it catches a super-linear blow-up, not a slow CI runner.
 */
export function timeBudget(length: number): number {
	return 200 + 0.05 * length;
}

/**
 * The patches that turn the LF version of a text into its `eol` version:
 * every `\n` replaced, in text order (`mapSpan` reads them as such).
 */
function lineEndingPatches(lf: string, eol: string): TextPatch[] {
	const patches: TextPatch[] = [];
	for (let i = lf.indexOf("\n"); i !== -1; i = lf.indexOf("\n", i + 1))
		patches.push({ start: i, end: i + 1, replacement: eol });
	return patches;
}

/**
 * One line per diagnostic of `text`, its loc moved by `patches`, sorted:
 * comparable across line endings. An offset between the `\r` and the `\n`
 * of a line break counts as after it: a span that stops inside a line break
 * (a parse error on it covers its first character) covers that break.
 */
function lintFingerprint(
	text: string,
	diagnostics: readonly LintDiagnostic[],
	patches: readonly TextPatch[] = [],
): string[] {
	const snap = (o: number) =>
		text[o - 1] === "\r" && text[o] === "\n" ? o + 1 : o;
	return diagnostics
		.map((d) => {
			const loc = d.loc ? mapSpan(patches, d.loc) : null;
			return loc ? `${d.code}@${snap(loc.start)}-${snap(loc.end)}` : d.code;
		})
		.sort();
}

/**
 * I-line-endings: a file whose line endings are all `\r\n` (Windows) or
 * all `\r` (old Mac) means the same as its LF version, through the whole
 * chain: same parse outcome, same compilation (compared like
 * `format-preserves-meaning`, no extra rule in normalize.ts), the same
 * formatted text (the formatter always writes LF), the same lint codes at
 * the same places once the line endings are mapped, and preferred fixes
 * that give the same text with the file's own line endings kept.
 */
function lineEndingsViolation(p: Prepared): Violation | null {
	const id = "line-endings";
	const lf = p.withLineEndings("\n");
	for (const [name, eol] of [
		["CRLF", "\r\n"],
		["CR", "\r"],
	] as const) {
		const other = p.withLineEndings(eol);
		if (other === lf) continue;
		if (lf.parse.ok !== other.parse.ok)
			return violation(
				id,
				`${name} ${other.parse.ok ? "parses" : "does not parse"}, LF ${lf.parse.ok ? "does" : "does not"}`,
			);
		if (lf.compile?.ok && other.compile && !other.compile.ok)
			return violation(id, `${name} no longer compiles`, other.compile.error);
		if (lf.compile?.ok && other.compile?.ok) {
			const diff = firstDifference(
				normalize(lf.compile.value),
				normalize(other.compile.value),
			);
			if (diff)
				return violation(
					id,
					`${name} compiles differently at ${pathShape(diff)}`,
				);
		}
		if (lf.format.ok && other.format.ok) {
			if (lf.format.value.content !== other.format.value.content)
				return violation(id, `${name} formats differently`);
		} else if (lf.format.ok !== other.format.ok)
			return violation(id, `formatGram throws on only one of LF and ${name}`);
		if (lf.lint.ok && other.lint.ok) {
			const patches = lineEndingPatches(lf.source, eol);
			const expected = lintFingerprint(
				other.source,
				lf.lint.value,
				patches,
			).join(", ");
			const actual = lintFingerprint(other.source, other.lint.value).join(", ");
			if (expected !== actual)
				return violation(id, `${name} lints differently`);
			const lfFixed = lf.fixed;
			const otherFixed = other.fixed;
			if (
				lfFixed &&
				otherFixed &&
				otherFixed.after.source !== lfFixed.after.source.replace(/\n/g, eol)
			)
				return violation(
					id,
					`the preferred fixes give a different text in ${name}`,
				);
		}
	}
	return null;
}

/** The lists of a `DiffResult` that are changes: all of them must be empty. */
const DIFF_LISTS = [
	"meta",
	"ingredients",
	"preparations",
	"timings",
	"sections",
	"temperatures",
	"timers",
	"checkpoints",
	"modules",
] as const;

/**
 * The first temperature of `sections` whose canonical Celsius value is not
 * what `toCelsius` gives from its quantity and unit (present exactly when
 * the number is finite and the unit `°C` or `°F`, finite, and on a range
 * its bounds too), described; `undefined` when every one is right.
 */
function wrongCelsius(sections: ProcessedSection[]): string | undefined {
	for (const section of sections) {
		for (const step of section.steps) {
			if (step.type !== "step") continue;
			for (const token of step.content) {
				if (typeof token !== "object" || token?.type !== "temperature")
					continue;
				const temp = token as ProcessedTemperature;
				const q = temp.quantity;
				const numeric = q && Number.isFinite(q.value) ? q : undefined;
				const known = normalizeTemperatureUnit(temp.unit) !== null;
				const expected =
					numeric && known ? toCelsius(numeric.value, temp.unit) : null;
				const written = `^{${q?.text ?? temp.text ?? ""}${temp.unit ?? ""}}`;
				if ((temp.celsius ?? null) !== expected)
					return `${written} has celsius ${temp.celsius}, expected ${expected ?? "none"}`;
				if (temp.celsius !== undefined && !Number.isFinite(temp.celsius))
					return `${written} has a celsius that is not finite`;
				const bounds =
					expected !== null && numeric?.type === "range"
						? [
								toCelsius(numeric.range.min, temp.unit),
								toCelsius(numeric.range.max, temp.unit),
							]
						: null;
				const range =
					bounds && bounds[0] !== null && bounds[1] !== null
						? { min: bounds[0], max: bounds[1] }
						: undefined;
				if (canonical(temp.celsiusRange) !== canonical(range))
					return `${written} has celsiusRange ${JSON.stringify(temp.celsiusRange)}, expected ${JSON.stringify(range) ?? "none"}`;
			}
		}
	}
	return undefined;
}

/** The keys a mention or a shopping entry carries an amount under. */
const AMOUNT_KEYS = new Set([
	"qty",
	"value",
	"min",
	"max",
	"normalizedMass",
	"purchasingMass",
]);

/**
 * The first number of `value` (walked whole) that is not finite, as a path;
 * `undefined` when every one is. A compilation never holds one on purpose:
 * `JSON.stringify` would write it `null`.
 */
function nonFinite(value: unknown, path = "$"): string | undefined {
	if (typeof value === "number")
		return Number.isFinite(value) ? undefined : path;
	if (!value || typeof value !== "object") return undefined;
	for (const [key, child] of Object.entries(value)) {
		const found = nonFinite(child, step(value, path, key));
		if (found) return found;
	}
	return undefined;
}

/** The path of `key` inside `parent`: `[i]` for an array, `.key` otherwise. */
function step(parent: object, path: string, key: string): string {
	return Array.isArray(parent) ? `${path}[${key}]` : `${path}.${key}`;
}

/** A path with its indices dropped, stable across inputs: `$.shopping_list[].qty`. */
function amountPath(path: string): string {
	return path.replace(/\[\d+\]/g, "[]");
}

/**
 * The first amount below zero in the mentions (`sections[].ingredients`,
 * `sections[].cookware`, `cookware`) and the shopping list of `result`, as
 * a path; `undefined` when there is none. The parser refuses a negative
 * quantity, and a subtracted term of a sum is a positive `qty` with
 * `minus: true`. Temperatures (which go below zero) are not mentions.
 */
function negativeAmount(result: CompilationResult): string | undefined {
	const walk = (value: unknown, path: string): string | undefined => {
		if (!value || typeof value !== "object") return undefined;
		for (const [key, child] of Object.entries(value)) {
			const here = step(value, path, key);
			if (typeof child === "number" && AMOUNT_KEYS.has(key) && child < 0)
				return here;
			const found = walk(child, here);
			if (found) return found;
		}
		return undefined;
	};
	return (
		result.sections
			.map(
				(section, i) =>
					walk(section.ingredients, `$.sections[${i}].ingredients`) ??
					walk(section.cookware, `$.sections[${i}].cookware`),
			)
			.find(Boolean) ??
		walk(result.cookware, "$.cookware") ??
		walk(result.shopping_list, "$.shopping_list")
	);
}

/** The analyzed compilation of an `analyze` outcome, when there is one. */
function analyzedResult(
	outcome: Outcome<unknown> | null,
): CompilationResult | undefined {
	return outcome?.ok
		? (outcome.value as { result: CompilationResult }).result
		: undefined;
}

/**
 * Every `id` and every `usageId` the mentions of `sections` carry, at any
 * depth (the options of an alternative, the parent of a composite).
 */
function mentionNames(sections: readonly ProcessedSection[]): {
	ids: Set<string>;
	usageIds: Set<string>;
} {
	const ids = new Set<string>();
	const usageIds = new Set<string>();
	const walk = (value: unknown) => {
		if (!value || typeof value !== "object") return;
		const record = value as Record<string, unknown>;
		if (typeof record.id === "string") ids.add(record.id);
		if (typeof record.usageId === "string") usageIds.add(record.usageId);
		for (const child of Object.values(record)) walk(child);
	};
	for (const section of sections) walk(section.ingredients);
	return { ids, usageIds };
}

/**
 * The first entry of the shopping list of `result` that no mention of the
 * recipe accounts for, described: an `id` that is neither a mention's nor
 * in the registry, a `usageIds` entry no mention has, a composite child no
 * mention names. `undefined` when every entry comes from the recipe.
 * `canonical`: the database the analyzer gathered the entries by, whose
 * ids it puts on them (`farine` gathered under `flour`, on purpose: see
 * `analyzer/src/shopping_aggregation.ts`).
 */
function inventedEntry(
	result: CompilationResult,
	canonical: Record<string, unknown> = {},
): string | undefined {
	const { ids, usageIds } = mentionNames(result.sections);
	const known = (id: unknown) =>
		typeof id === "string" &&
		(ids.has(id) ||
			Object.hasOwn(result.registry.ingredients, id) ||
			Object.hasOwn(canonical, id));
	for (const entry of result.shopping_list) {
		const record = entry as {
			id?: unknown;
			usageIds?: unknown[];
			usage?: { id?: unknown }[];
		};
		if (!known(record.id))
			return `entry ${JSON.stringify(record.id)} is no mention of the recipe`;
		const stray = record.usageIds?.find(
			(u) => typeof u !== "string" || !usageIds.has(u),
		);
		if (stray !== undefined)
			return `entry ${record.id} gathers usageId ${JSON.stringify(stray)}, which no mention has`;
		const child = record.usage?.find((u) => u.id !== undefined && !known(u.id));
		if (child)
			return `composite ${record.id} draws ${JSON.stringify(child.id)}, which no mention names`;
	}
	return undefined;
}

export const INVARIANTS: readonly Invariant[] = [
	{
		id: "parse-contract",
		check: ({ parse, source }) => {
			if (parse.ok) return null;
			const e = parse.error;
			if (!(e instanceof GramParseError)) {
				return violation(
					"parse-contract",
					`getAST threw ${describe(e)} instead of GramParseError`,
					e,
				);
			}
			if (
				!Number.isInteger(e.offset) ||
				e.offset < 0 ||
				e.offset > source.length
			) {
				return violation(
					"parse-contract",
					"GramParseError.offset outside [0, source.length]",
				);
			}
			if (typeof e.expected !== "string" || e.expected.trim() === "") {
				return violation("parse-contract", "GramParseError.expected is empty");
			}
			return null;
		},
	},
	{
		id: "compile-no-throw",
		check: (p) => noThrow("compile-no-throw", p.compile, "compile"),
	},
	{
		id: "analyze-no-throw",
		check: (p) => noThrow("analyze-no-throw", p.analyze, "analyze"),
	},
	{
		id: "format-no-throw",
		check: (p) => noThrow("format-no-throw", p.format, "formatGram"),
	},
	{
		id: "format-idempotent",
		check: (p) => {
			const once = p.format;
			const twice = p.reformat;
			if (!once.ok || !twice) return null;
			if (!twice.ok)
				return violation(
					"format-idempotent",
					`second formatGram threw ${describe(twice.error)}`,
					twice.error,
				);
			if (twice.value.content !== once.value.content) {
				const rules = Object.entries(twice.value.changes)
					.filter(([, n]) => n !== 0 && n !== false)
					.map(([rule]) => rule);
				return violation(
					"format-idempotent",
					`second pass changed the output (${rules.join(", ") || "no rule reported"})`,
				);
			}
			if (hasChanges(twice.value.changes)) {
				return violation(
					"format-idempotent",
					"second pass reported changes on an unchanged output",
				);
			}
			return null;
		},
	},
	{
		// The AST an editor hands the formatter changes nothing: the output and
		// the changes it reports are the ones of a formatter that parses alone.
		id: "format-ast-equivalent",
		check: (p) => {
			const plain = p.format;
			const withAst = p.formatWithAst;
			if (!plain.ok || !withAst) return null;
			if (!withAst.ok) {
				return violation(
					"format-ast-equivalent",
					`formatGram with the source's AST threw ${describe(withAst.error)}`,
					withAst.error,
				);
			}
			if (withAst.value.content !== plain.value.content) {
				return violation(
					"format-ast-equivalent",
					"formatGram gives another output with the source's AST",
				);
			}
			if (
				JSON.stringify(withAst.value.changes) !==
				JSON.stringify(plain.value.changes)
			) {
				return violation(
					"format-ast-equivalent",
					"formatGram reports other changes with the source's AST",
				);
			}
			return null;
		},
	},
	{
		id: "format-preserves-meaning",
		check: (p) => {
			// An input that does not parse may be "repaired" by the formatter:
			// not a violation. One whose compilation throws is I2's business.
			if (!p.parse.ok || !p.compile?.ok) return null;
			const after = p.formattedCompile;
			if (!after || !p.format.ok) return null;
			const changes = p.format.value.changes;
			if (MEANING_REPAIRS.some((rule) => changes[rule])) return null;
			if (!after.parse.ok) {
				return violation(
					"format-preserves-meaning",
					"formatted source no longer parses",
					after.parse.error,
				);
			}
			if (!after.compile?.ok) {
				return violation(
					"format-preserves-meaning",
					"formatted source no longer compiles",
					after.compile?.error,
				);
			}
			const diff = firstDifference(
				normalize(p.compile.value),
				normalize(after.compile.value),
			);
			if (!diff) return null;
			return violation(
				"format-preserves-meaning",
				`compilation differs after formatting at ${pathShape(diff)}`,
			);
		},
	},
	{
		id: "lint-contract",
		check: (p) => {
			const thrown = noThrow("lint-contract", p.lint, "lintDocument");
			if (thrown || !p.lint.ok) return thrown;
			const known = new Set(allDiagnosticInfo().map((i) => i.code));
			const stray = p.lint.value.find((d) => !known.has(d.code));
			if (stray) {
				return violation(
					"lint-contract",
					`lintDocument returned ${stray.code}, which allDiagnosticInfo() does not list`,
				);
			}
			const outside = p.lint.value.find(
				(d) =>
					d.loc &&
					(d.loc.start < 0 ||
						d.loc.end < d.loc.start ||
						d.loc.start > p.source.length),
			);
			if (outside) {
				return violation(
					"lint-contract",
					`${outside.code} has a loc outside the source`,
				);
			}
			return null;
		},
	},
	{
		id: "fix-idempotent",
		check: (p) => {
			const fixed = p.fixed;
			if (!fixed || fixed.applied.length === 0) return null;
			const codes = [...new Set(fixed.applied.map((a) => a.diagnostic.code))]
				.sort()
				.join(", ");
			const { after } = fixed;
			if (p.parse.ok && !after.parse.ok)
				return violation(
					"fix-idempotent",
					`the preferred fixes of ${codes} break the parse`,
				);
			if (p.compile?.ok && !after.compile?.ok)
				return violation(
					"fix-idempotent",
					`the preferred fixes of ${codes} break the compilation`,
				);
			const relinted = after.lint;
			if (!relinted.ok)
				return noThrow(
					"fix-idempotent",
					relinted,
					"lintDocument on the fixed text",
				);
			const back = fixed.applied.find(({ diagnostic }) =>
				comesBack(fixed.patches, diagnostic, relinted.value),
			);
			if (back)
				return violation(
					"fix-idempotent",
					`${back.diagnostic.code} comes back after its preferred fix`,
				);
			return null;
		},
	},
	{
		id: "line-endings",
		check: lineEndingsViolation,
	},
	{
		id: "scale-no-throw",
		check: (p) => {
			const failed = p.scaled?.find(({ outcome }) => !outcome.ok);
			return failed
				? noThrow(
						"scale-no-throw",
						failed.outcome,
						`applyScale ×${failed.factor}`,
					)
				: null;
		},
	},
	{
		id: "scheduler-modes-no-throw",
		check: (p) => {
			const failed = p.laidOut?.find(({ outcome }) => !outcome.ok);
			return failed
				? noThrow(
						"scheduler-modes-no-throw",
						failed.outcome,
						`layout + runSheet (${failed.choice.miseEnPlace}, ${failed.choice.rests})`,
					)
				: null;
		},
	},
	{
		id: "diff-reflexive",
		check: (p) => {
			const diffed = p.selfDiff;
			const thrown = noThrow("diff-reflexive", diffed, "diffRecipes");
			if (thrown || !diffed?.ok) return thrown;
			const diff = diffed.value;
			const changed = [
				...(diff.titleChanged ? ["title"] : []),
				...DIFF_LISTS.filter((key) => diff[key].length > 0),
			];
			if (changed.length > 0)
				return violation(
					"diff-reflexive",
					`diffRecipes(r, r) reports changes in ${changed.join(", ")}`,
				);
			if (diff.hasChanges)
				return violation(
					"diff-reflexive",
					"diffRecipes(r, r) has hasChanges with every list empty",
				);
			return null;
		},
	},
	{
		id: "mention-copies",
		check: (p) => {
			const stages: [string, CompilationResult | undefined][] = [
				["compile", p.compile?.ok ? p.compile.value : undefined],
				...(p.scaled ?? []).map(
					({ factor, outcome }) =>
						[
							`applyScale ×${factor}`,
							outcome.ok ? outcome.value : undefined,
						] as [string, CompilationResult | undefined],
				),
				[
					"analyze",
					p.analyze?.ok
						? (p.analyze.value as { result: CompilationResult }).result
						: undefined,
				],
			];
			for (const [stage, result] of stages) {
				const stray = result && strayCopy(result.sections);
				if (stray)
					return violation(
						"mention-copies",
						`after ${stage}, a copy of ${stray} differs from its section entry`,
					);
			}
			return null;
		},
	},
	{
		id: "temperature-canonical",
		check: (p) => {
			const stages: [string, CompilationResult | undefined][] = [
				["compile", p.compile?.ok ? p.compile.value : undefined],
				[
					"analyze",
					p.analyze?.ok
						? (p.analyze.value as { result: CompilationResult }).result
						: undefined,
				],
			];
			for (const [stage, result] of stages) {
				const wrong = result && wrongCelsius(result.sections);
				if (wrong)
					return violation("temperature-canonical", `after ${stage}, ${wrong}`);
			}
			return null;
		},
	},
	{
		// Compiling and analyzing the same source twice gives the same JSON
		// (`schedule-properties.test.ts` holds it for compile on generated
		// recipes, `conformance/` for the goldens it pins): no state leaks
		// from one call into the next, no order depends on a Map or a clock.
		id: "deterministic",
		check: (p) => {
			if (!p.compile?.ok) return null;
			const again = new Prepared(p.source, p.database);
			if (!again.compile?.ok)
				return violation("deterministic", "a second compile threw");
			const first = JSON.stringify(p.compile.value);
			const second = JSON.stringify(again.compile.value);
			if (first !== second) {
				const diff = firstDifference(p.compile.value, again.compile.value);
				return violation(
					"deterministic",
					`a second compile differs at ${diff ? pathShape(diff) : "?"}`,
				);
			}
			const analyzed = analyzedResult(p.analyze);
			const reanalyzed = analyzedResult(again.analyze);
			if (
				analyzed &&
				(!reanalyzed || JSON.stringify(analyzed) !== JSON.stringify(reanalyzed))
			) {
				const diff = reanalyzed && firstDifference(analyzed, reanalyzed);
				return violation(
					"deterministic",
					`a second analyze differs at ${diff ? pathShape(diff) : "?"}`,
				);
			}
			return null;
		},
	},
	{
		// After `applyScale`, every number stays finite and every amount of a
		// mention or of the shopping list stays at or above zero. Ratios are
		// not compared: rounding and unit changes move them on purpose.
		id: "scale-bounds",
		check: (p) => {
			if (!p.compile?.ok || !p.scaled) return null;
			// What the source already writes (`{1e999}`) is not scaling's doing.
			if (nonFinite(p.compile.value) || negativeAmount(p.compile.value))
				return null;
			for (const { factor, outcome } of p.scaled) {
				if (!outcome.ok) continue; // scale-no-throw's business
				const infinite = nonFinite(outcome.value);
				if (infinite)
					return violation(
						"scale-bounds",
						`after applyScale ×${factor}, ${amountPath(infinite)} is not finite`,
					);
				const negative = negativeAmount(outcome.value);
				if (negative)
					return violation(
						"scale-bounds",
						`after applyScale ×${factor}, ${amountPath(negative)} is below zero`,
					);
			}
			return null;
		},
	},
	{
		// A plan for a serving time ends by it: `project()` lays the timeline
		// out backwards from the service (offset = serve - totalTime), so no
		// block of a plan declared feasible ends after it. Every block, feasible
		// or not, has finite instants and starts before it ends. A plan declared
		// impossible (reasons) is never asked to fit.
		id: "serve-contract",
		check: (p) => {
			const serve = Date.parse(`${SERVE_AT}Z`);
			for (const { name, outcome } of p.served ?? []) {
				if (!outcome.ok)
					return noThrow("serve-contract", outcome, `tryServeAt (${name})`);
				const candidate = outcome.value;
				for (const block of candidate.plan.recipes[0]?.blocks ?? []) {
					const start = Date.parse(block.start);
					const end = Date.parse(block.end);
					if (!Number.isFinite(start) || !Number.isFinite(end))
						return violation(
							"serve-contract",
							`${name}: a ${block.kind} block has an instant that is not finite`,
						);
					if (start > end)
						return violation(
							"serve-contract",
							`${name}: a ${block.kind} block starts after it ends`,
						);
					if (candidate.ok && end > serve)
						return violation(
							"serve-contract",
							`${name}: a feasible plan has a ${block.kind} block ending after the service`,
						);
				}
			}
			return null;
		},
	},
	{
		// The shopping list holds no amount that is not a number and invents
		// no ingredient: every entry, after compile and after analyze, comes
		// from a mention of the recipe (one entry per section and per unit is
		// fine, as are intermediates `&ref` the cook buys, and the database's
		// own id on an entry the analyzer gathered aliases under).
		id: "shopping-list-sound",
		check: (p) => {
			const stages: [string, CompilationResult | undefined, object][] = [
				["compile", p.compile?.ok ? p.compile.value : undefined, {}],
				["analyze", analyzedResult(p.analyze), p.database],
			];
			for (const [stage, result, canonical] of stages) {
				if (!result) continue;
				const infinite = nonFinite(result.shopping_list, "$.shopping_list");
				if (infinite)
					return violation(
						"shopping-list-sound",
						`after ${stage}, ${amountPath(infinite)} is not finite`,
					);
				const invented = inventedEntry(
					result,
					canonical as Record<string, unknown>,
				);
				if (invented)
					return violation(
						"shopping-list-sound",
						`after ${stage}, ${invented}`,
					);
			}
			return null;
		},
	},
	{
		id: "compose-memory-host",
		check: async (p) => {
			const composed = await p.composed;
			if (!composed || composed.ok) return null;
			return violation(
				"compose-memory-host",
				`${composed.stage} threw ${describe(composed.error)} (${composed.shape})`,
				composed.error,
			);
		},
	},
	{
		id: "time-budget",
		check: (p) => {
			const elapsed = (q: Prepared) =>
				q.parse.ms + (q.compile?.ms ?? 0) + q.format.ms + q.lint.ms;
			const budget = timeBudget(p.source.length);
			let ms = elapsed(p);
			// A GC pause or a cold JIT is not a blow-up: measure twice more, keep the best.
			for (let i = 0; i < 2 && ms > budget; i++)
				ms = Math.min(ms, elapsed(new Prepared(p.source, p.database)));
			if (ms <= budget) return null;
			return violation(
				"time-budget",
				`parse + compile + format + lint took ${Math.round(ms)} ms, budget ${Math.round(budget)} ms`,
			);
		},
	},
];

export function invariantsById(ids: readonly string[]): Invariant[] {
	return ids.map((id) => {
		const inv = INVARIANTS.find((i) => i.id === id);
		if (!inv)
			throw new Error(
				`unknown invariant "${id}" (known: ${INVARIANTS.map((i) => i.id).join(", ")})`,
			);
		return inv;
	});
}
