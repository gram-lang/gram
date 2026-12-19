/**
 * Where the frontmatter's keys are written, read from the text. The AST
 * keeps the frontmatter as a plain `meta` object, with no position for its
 * keys, and has none at all while the block is being typed (no closing `---`
 * yet): the completion, the hover and the deprecated key's diagnostic read
 * the text instead, and tolerate the lines the grammar leaves out (`# …`, an
 * indented line) without taking them for keys.
 *
 * @experimental Part of `@gram-lang/modules/lint`, whose shape may still
 * change in a minor release.
 */

/** One `key: value` line of the frontmatter. Offsets in UTF-16 code units. */
export interface FrontmatterKeyLine {
	key: string;
	/** 0-based line of the key. */
	line: number;
	/** Where the key's name is written. */
	start: number;
	end: number;
	/** The whole line, its line break included (where the text has one). */
	lineStart: number;
	lineEnd: number;
}

export interface FrontmatterBlock {
	/** 0-based line of the opening `---`: past the blank lines and `//` comments before it. */
	startLine: number;
	/** The key lines, in the order written. */
	keys: FrontmatterKeyLine[];
	/**
	 * The line that ends the block: its closing `---` when `closed`, or the
	 * first line that cannot belong to a frontmatter (or one past the last
	 * line of the text).
	 */
	endLine: number;
	closed: boolean;
}

const KEY_LINE = /^([\p{L}\p{N}_-]+)[ \t]*:/u;

/** A line a frontmatter being written can hold: a key, a blank, a `# …` or an indented line. */
function looksLikeFrontmatter(line: string): boolean {
	return (
		line.trim() === "" ||
		KEY_LINE.test(line) ||
		line.startsWith("#") ||
		/^[ \t]/.test(line)
	);
}

const FENCE = /^[ \t]*---[ \t]*$/;

/** A line the grammar takes before the opening `---`: a blank or a `//` comment (#400). */
const isLead = (line: string) => /^[ \t]*(?:\/\/.*)?$/.test(line);

interface TextLine {
	content: string;
	start: number;
	next: number;
}

function linesOf(text: string, from: number): TextLine[] {
	const lines: TextLine[] = [];
	let offset = from;
	while (true) {
		const nl = text.indexOf("\n", offset);
		const next = nl === -1 ? text.length : nl + 1;
		lines.push({
			content: text
				.slice(offset, nl === -1 ? text.length : nl)
				.replace(/\r$/, ""),
			start: offset,
			next,
		});
		if (nl === -1) return lines;
		offset = next;
	}
}

/**
 * The frontmatter of `text`, or null when the text does not open one: a
 * `---` line with only blank lines and `//` comments before it, after an
 * optional byte order mark, as the grammar reads it. A closed block holds
 * every line up to its closing `---`, whatever they are (the grammar reads
 * the keys and leaves the rest out); one still being typed stops at the
 * first line that cannot belong to a frontmatter.
 */
export function scanFrontmatter(text: string): FrontmatterBlock | null {
	const bom = text.charCodeAt(0) === 0xfeff ? 1 : 0;
	const lines = linesOf(text, bom);
	let startLine = 0;
	while (startLine < lines.length && isLead(lines[startLine]!.content))
		startLine++;
	if (startLine >= lines.length || !FENCE.test(lines[startLine]!.content))
		return null;
	let close = startLine + 1;
	while (close < lines.length && !FENCE.test(lines[close]!.content)) close++;
	const closed = close < lines.length;

	const keys: FrontmatterKeyLine[] = [];
	for (let line = startLine + 1; line < lines.length; line++) {
		const { content, start, next } = lines[line]!;
		if (closed && line === close)
			return { keys, startLine, endLine: line, closed: true };
		if (!closed && !looksLikeFrontmatter(content))
			return { keys, startLine, endLine: line, closed: false };
		const key = KEY_LINE.exec(content)?.[1];
		if (key !== undefined) {
			keys.push({
				key,
				line,
				start,
				end: start + key.length,
				lineStart: start,
				lineEnd: next,
			});
		}
	}
	return { keys, startLine, endLine: lines.length, closed: false };
}

/** True when `line` lies inside the block, between its opening line and its end. */
export function isFrontmatterLine(
	block: FrontmatterBlock,
	line: number,
): boolean {
	return line > block.startLine && line < block.endLine;
}

/** The key whose name covers `offset`, if any. */
export function frontmatterKeyAt(
	block: FrontmatterBlock,
	offset: number,
): FrontmatterKeyLine | undefined {
	return block.keys.find((k) => k.start <= offset && offset <= k.end);
}
