/**
 * Text excerpt: a preview block (```markdown, ```md, ```text) checked against
 * the real output of a view, and rewritten from it.
 *
 * - The block is a series of slices separated by lines holding only `...`.
 * - Each slice must appear in the output as consecutive lines, the slices in
 *   the same order. The start and the end of the output are free: a preview
 *   shows a part (E4).
 * - Lines are compared exactly, trailing spaces and tabs aside. Blank lines at
 *   the edges of a slice are layout and are not compared. No-break spaces
 *   count, and messages show them.
 * - `projectText` re-anchors each slice that changed on its first and its last
 *   line (identical, else the closest) and puts the real lines between them.
 *   If an anchor cannot be found, it gives up (E5).
 */

/** A line holding only this marks omitted lines. */
export const OMIT_LINE = "...";

export class TextExcerptError extends Error {
	override name = "TextExcerptError";
}

/** Lines that differ by less than this are not the same line any more. */
const ANCHOR_SIMILARITY = 0.5;

interface Slice {
	/** The compared lines, normalized. */
	lines: string[];
	/** The block's lines from `start` (0-based, included) to `end` (excluded). */
	start: number;
	end: number;
}

interface ParsedExcerpt {
	/** The block's lines, as written. */
	raw: string[];
	slices: Slice[];
}

export type TextMismatchKind = "missing" | "order";

export interface TextMismatch {
	kind: TextMismatchKind;
	/** 1-based line of the block the mismatch points at. */
	line: number;
	expected?: string;
	actual?: string;
	message: string;
}

const splitLines = (text: string): string[] =>
	text.split("\n").map((line) => line.replace(/\r$/, ""));

/** A line as compared: without trailing spaces or tabs (no-break spaces stay). */
const normalize = (line: string): string => line.replace(/[ \t]+$/, "");

const isOmit = (line: string): boolean => line.trim() === OMIT_LINE;

function parseTextExcerpt(excerpt: string): ParsedExcerpt {
	const raw = splitLines(excerpt);
	const slices: Slice[] = [];
	let from = 0;
	const close = (to: number) => {
		let start = from;
		let end = to;
		while (start < end && normalize(raw[start]) === "") start++;
		while (end > start && normalize(raw[end - 1]) === "") end--;
		if (start < end) {
			slices.push({ lines: raw.slice(start, end).map(normalize), start, end });
		}
	};
	raw.forEach((line, index) => {
		if (!isOmit(line)) return;
		close(index);
		from = index + 1;
	});
	close(raw.length);
	if (slices.length === 0) {
		throw new TextExcerptError(
			`a preview block needs at least one line besides "${OMIT_LINE}"`,
		);
	}
	return { raw, slices };
}

/** Earliest index from `from` on where the slice's lines are, or -1. */
function findSlice(lines: string[], actual: string[], from: number): number {
	for (let at = from; at + lines.length <= actual.length; at++) {
		if (lines.every((line, i) => line === actual[at + i])) return at;
	}
	return -1;
}

const SPECIAL_SPACES: Record<string, string> = {
	" ": "⍽",
	"\t": "→",
};

/** A line quoted for a message, its invisible characters shown. */
function show(line: string): { text: string; legend: string[] } {
	const legend = new Set<string>();
	let text = "";
	for (const char of line) {
		const code = char.codePointAt(0) ?? 0;
		const shown = SPECIAL_SPACES[char];
		if (shown) {
			legend.add(
				`${shown} = U+${code.toString(16).toUpperCase().padStart(4, "0")}`,
			);
			text += shown;
		} else if (/\p{Zs}|\p{Cf}/u.test(char) && char !== " ") {
			const name = `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
			text += `<${name}>`;
		} else {
			text += char;
		}
	}
	return { text: JSON.stringify(text), legend: [...legend] };
}

function withLegend(message: string, ...lines: (string | undefined)[]): string {
	const legend = new Set<string>();
	for (const line of lines) {
		if (line === undefined) continue;
		for (const entry of show(line).legend) legend.add(entry);
	}
	return legend.size === 0 ? message : `${message} (${[...legend].join(", ")})`;
}

/**
 * Where the slice comes closest to the output (the most alike lines, laid
 * over it from `from` on): the first line that differs there.
 */
function describeMissing(
	slice: Slice,
	actual: string[],
	from: number,
): TextMismatch {
	let best = -1;
	let bestScore = 0;
	for (let at = from; at < actual.length; at++) {
		let score = 0;
		slice.lines.forEach((line, i) => {
			const sim = similarity(line, actual[at + i] ?? "");
			if (sim >= ANCHOR_SIMILARITY) score += sim;
		});
		if (score > bestScore) {
			best = at;
			bestScore = score;
		}
	}
	const blockLine = slice.start + 1;
	if (best < 0) {
		const first = slice.lines[0];
		return {
			kind: "missing",
			line: blockLine,
			expected: first,
			message: withLegend(
				`block line ${blockLine}: ${show(first).text} is not in the output`,
				first,
			),
		};
	}
	const i = slice.lines.findIndex((line, k) => line !== actual[best + k]);
	const expected = slice.lines[i];
	const got = actual[best + i];
	const line = slice.start + i + 1;
	const what =
		got === undefined
			? "the output ends there"
			: `the output has ${show(got).text} (output line ${best + i + 1})`;
	return {
		kind: "missing",
		line,
		expected,
		actual: got,
		message: withLegend(
			`block line ${line}: expected ${show(expected).text}, ${what}`,
			expected,
			got,
		),
	};
}

/**
 * The differences between a preview block and the real output: an empty list
 * when every slice is there, in order.
 */
export function matchText(excerpt: string, actual: string): TextMismatch[] {
	const { slices } = parseTextExcerpt(excerpt);
	const output = splitLines(actual).map(normalize);
	const mismatches: TextMismatch[] = [];
	let cursor = 0;
	for (const slice of slices) {
		const at = findSlice(slice.lines, output, cursor);
		if (at >= 0) {
			cursor = at + slice.lines.length;
			continue;
		}
		if (findSlice(slice.lines, output, 0) >= 0) {
			const line = slice.start + 1;
			mismatches.push({
				kind: "order",
				line,
				message: `block line ${line}: this slice is in the output, but before the slice above it`,
			});
			continue;
		}
		mismatches.push(describeMissing(slice, output, cursor));
	}
	return mismatches;
}

/** 1 for identical lines, 0 for nothing in common (Levenshtein ratio). */
function similarity(a: string, b: string): number {
	if (a === b) return 1;
	if (a.length === 0 || b.length === 0) return 0;
	let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		for (let j = 1; j <= b.length; j++) {
			current[j] = Math.min(
				previous[j] + 1,
				current[j - 1] + 1,
				previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
			);
		}
		previous = current;
	}
	return 1 - previous[b.length] / Math.max(a.length, b.length);
}

interface Anchors {
	start: number;
	/** Included. */
	end: number;
}

/**
 * The output lines a changed slice now stands for, from `from` on: its first
 * and last lines found again, identical ones first, then the span closest to
 * the slice's length, then the most alike, then the earliest.
 */
function anchor(slice: Slice, output: string[], from: number): Anchors | null {
	const first = slice.lines[0];
	const last = slice.lines[slice.lines.length - 1];
	const length = slice.lines.length;
	const candidates = (line: string) =>
		output
			.map((text, index) => ({ index, score: similarity(line, text) }))
			.filter((c) => c.index >= from && c.score >= ANCHOR_SIMILARITY);
	const starts = candidates(first);
	const ends = length === 1 ? starts : candidates(last);

	let best: { anchors: Anchors; key: number[] } | null = null;
	for (const s of starts) {
		for (const e of ends) {
			if (length === 1 ? e.index !== s.index : e.index <= s.index) continue;
			const exact = (s.score === 1 ? 1 : 0) + (e.score === 1 ? 1 : 0);
			const key = [
				-exact,
				Math.abs(e.index - s.index + 1 - length),
				-(s.score + e.score),
				s.index,
			];
			if (!best || isBefore(key, best.key)) {
				best = { anchors: { start: s.index, end: e.index }, key };
			}
		}
	}
	return best?.anchors ?? null;
}

const isBefore = (a: number[], b: number[]): boolean => {
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) return a[i] < b[i];
	}
	return false;
};

/**
 * The preview block rewritten from the real output: each slice still in the
 * output is kept as written, each changed slice is replaced by the output
 * lines between its re-found anchors (E5). `...` lines and the blank lines
 * around them are kept. Returns `null` when an anchor cannot be found: the
 * block is then fixed by hand.
 *
 * The result always matches: `matchText(projectText(e, a), a)` is empty.
 */
export function projectText(excerpt: string, actual: string): string | null {
	const { raw, slices } = parseTextExcerpt(excerpt);
	const output = splitLines(actual).map(normalize);
	const lines = [...raw];
	// Replacements from the bottom up, so the indexes above stay right.
	const replacements: { slice: Slice; lines: string[] }[] = [];
	let cursor = 0;
	for (const slice of slices) {
		const at = findSlice(slice.lines, output, cursor);
		if (at >= 0) {
			cursor = at + slice.lines.length;
			continue;
		}
		const anchors = anchor(slice, output, cursor);
		if (!anchors) return null;
		replacements.push({
			slice,
			lines: output.slice(anchors.start, anchors.end + 1),
		});
		cursor = anchors.end + 1;
	}
	for (const { slice, lines: real } of replacements.reverse()) {
		lines.splice(slice.start, slice.end - slice.start, ...real);
	}
	return lines.join("\n");
}
