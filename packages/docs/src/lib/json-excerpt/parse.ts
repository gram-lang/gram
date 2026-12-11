/**
 * Excerpt parser: reads a JSON excerpt as shown in the docs, with a closed set
 * of markers for the parts left out.
 *
 * - `// ...` on its own line inside an array: elements omitted there.
 *   Inside an object it is accepted and ignored (keys may always be omitted).
 * - `[ ... ]` in value position: any array.
 * - `/* ... *\/` in value position: any value.
 *
 * Trailing commas are allowed. A fragment (`"key": value, ...`) is read as the
 * body of an object. Any other comment is an error.
 */

/** Any value (written `/* ... *\/`). */
export const ANY: unique symbol = Symbol("json-excerpt:any");
/** Any array (written `[ ... ]`). */
export const ANY_ARRAY: unique symbol = Symbol("json-excerpt:anyArray");
/** Omitted array elements (written `// ...`). */
export const OMIT: unique symbol = Symbol("json-excerpt:omit");

export type ExcerptMarker = typeof ANY | typeof ANY_ARRAY | typeof OMIT;

export type ExcerptNode =
	| null
	| boolean
	| number
	| string
	| ExcerptMarker
	| ExcerptNode[]
	| { [key: string]: ExcerptNode };

export interface Excerpt {
	root: ExcerptNode;
	/** The text was a `"key": value` fragment, not a whole JSON value. */
	fragment: boolean;
}

/**
 * Containers of a parsed excerpt that were written on one line. The printer
 * keeps them on one line, so that rewriting an excerpt changes only its values.
 */
const INLINE = new WeakMap<object, boolean>();

/** Whether a container was written on one line (undefined: not parsed). */
export const isInline = (node: object): boolean | undefined => INLINE.get(node);

/** Gives `to` the layout of `from`, when `from` has one. */
export function copyLayout<T extends ExcerptNode>(from: ExcerptNode, to: T): T {
	if (
		from !== null &&
		typeof from === "object" &&
		to !== null &&
		typeof to === "object"
	) {
		const inline = INLINE.get(from);
		if (inline !== undefined) INLINE.set(to, inline);
	}
	return to;
}

export class ExcerptSyntaxError extends Error {
	override name = "ExcerptSyntaxError";
}

const SENTINEL_PREFIX = "\u0000json-excerpt:";
const SENTINELS: Record<string, ExcerptMarker> = {
	[`${SENTINEL_PREFIX}any`]: ANY,
	[`${SENTINEL_PREFIX}anyArray`]: ANY_ARRAY,
	[`${SENTINEL_PREFIX}omit`]: OMIT,
};
const sentinelLiteral = (name: "any" | "anyArray" | "omit") =>
	JSON.stringify(`${SENTINEL_PREFIX}${name}`);

const ANY_ARRAY_RE = /^\[\s*\.\.\.\s*\]/;

/** Index just past the JSON string starting at `start` (a `"`). */
function skipString(text: string, start: number): number {
	let i = start + 1;
	while (i < text.length) {
		const ch = text[i];
		if (ch === "\\") i += 2;
		else if (ch === '"') return i + 1;
		else i++;
	}
	throw new ExcerptSyntaxError("Unterminated string in JSON excerpt");
}

function isFragment(text: string): boolean {
	const start = text.search(/\S/);
	if (start < 0 || text[start] !== '"') return false;
	const end = skipString(text, start);
	return /^\s*:/.test(text.slice(end));
}

/** Last non-whitespace character written so far. */
function lastSignificant(out: string[]): string | undefined {
	for (let i = out.length - 1; i >= 0; i--) {
		const trimmed = out[i]!.trimEnd();
		if (trimmed.length > 0) return trimmed[trimmed.length - 1];
	}
	return undefined;
}

/** Removes a trailing `,` (and the whitespace after it) from the output. */
function dropTrailingComma(out: string[]): void {
	for (let i = out.length - 1; i >= 0; i--) {
		const trimmed = out[i]!.trimEnd();
		if (trimmed.length === 0) {
			out.pop();
			continue;
		}
		if (trimmed.endsWith(",")) out[i] = trimmed.slice(0, -1);
		return;
	}
}

/** Rewrites markers into sentinel strings and drops trailing commas. */
function toStrictJson(text: string): string {
	const out: string[] = [];
	const stack: Array<"{" | "["> = [];
	let i = 0;
	while (i < text.length) {
		const ch = text[i]!;
		if (ch === '"') {
			const end = skipString(text, i);
			out.push(text.slice(i, end));
			i = end;
			continue;
		}
		if (ch === "[") {
			const anyArray = ANY_ARRAY_RE.exec(text.slice(i));
			if (anyArray) {
				out.push(sentinelLiteral("anyArray"));
				i += anyArray[0].length;
				continue;
			}
			stack.push("[");
		} else if (ch === "{") {
			stack.push("{");
		} else if (ch === "]" || ch === "}") {
			stack.pop();
			dropTrailingComma(out);
		} else if (ch === "/" && text[i + 1] === "/") {
			const eol = text.indexOf("\n", i);
			const end = eol < 0 ? text.length : eol;
			const body = text.slice(i + 2, end).trim();
			if (body !== "...") {
				throw new ExcerptSyntaxError(
					`Unsupported comment "${text.slice(i, end).trim()}": only "// ..." is allowed`,
				);
			}
			const context = stack[stack.length - 1];
			if (context === undefined) {
				throw new ExcerptSyntaxError(
					'"// ..." is only allowed inside an array or an object',
				);
			}
			if (context === "[") {
				const prev = lastSignificant(out);
				out.push(prev === "[" || prev === "," ? "" : ",");
				out.push(`${sentinelLiteral("omit")},`);
			}
			i = end;
			continue;
		} else if (ch === "/" && text[i + 1] === "*") {
			const close = text.indexOf("*/", i + 2);
			if (close < 0) throw new ExcerptSyntaxError("Unterminated /* comment");
			const body = text.slice(i + 2, close).trim();
			if (body !== "...") {
				throw new ExcerptSyntaxError(
					`Unsupported comment "${text.slice(i, close + 2)}": only "/* ... */" is allowed`,
				);
			}
			const prev = lastSignificant(out);
			if (stack[stack.length - 1] === "{" && (prev === "{" || prev === ",")) {
				throw new ExcerptSyntaxError(
					'"/* ... */" stands for a value: write "key": /* ... */, or simply leave the key out',
				);
			}
			out.push(sentinelLiteral("any"));
			i = close + 2;
			continue;
		}
		out.push(ch);
		i++;
	}
	return out.join("");
}

/**
 * For each `{` and `[` of the text, in order, whether it closes on the same
 * line. Strings, comments and `[ ... ]` markers are skipped: they are not
 * containers of the parsed value.
 */
function containerLayouts(text: string): boolean[] {
	const layouts: boolean[] = [];
	const stack: Array<{ index: number; at: number }> = [];
	let i = 0;
	while (i < text.length) {
		const ch = text[i]!;
		if (ch === '"') {
			i = skipString(text, i);
			continue;
		}
		if (ch === "/" && text[i + 1] === "/") {
			const eol = text.indexOf("\n", i);
			i = eol < 0 ? text.length : eol;
			continue;
		}
		if (ch === "/" && text[i + 1] === "*") {
			const close = text.indexOf("*/", i + 2);
			i = close < 0 ? text.length : close + 2;
			continue;
		}
		if (ch === "[") {
			const anyArray = ANY_ARRAY_RE.exec(text.slice(i));
			if (anyArray) {
				i += anyArray[0].length;
				continue;
			}
		}
		if (ch === "{" || ch === "[") {
			stack.push({ index: layouts.length, at: i });
			layouts.push(false);
		} else if (ch === "}" || ch === "]") {
			const open = stack.pop();
			if (open) layouts[open.index] = !text.slice(open.at, i).includes("\n");
		}
		i++;
	}
	return layouts;
}

/**
 * Rebuilds the parsed value with its markers, giving each container the layout
 * it was written with. Containers are visited in the order they were written
 * (an object's integer-like keys, which JSON.parse moves first, aside).
 */
function revive(
	value: unknown,
	layouts: boolean[],
	cursor = { next: 0 },
): ExcerptNode {
	if (typeof value === "string") return SENTINELS[value] ?? value;
	if (Array.isArray(value)) {
		const items: ExcerptNode[] = [];
		const inline = layouts[cursor.next++];
		if (inline !== undefined) INLINE.set(items, inline);
		for (const item of value) {
			const node = revive(item, layouts, cursor);
			// Consecutive `// ...` lines mean the same thing as one.
			if (node === OMIT && items[items.length - 1] === OMIT) continue;
			items.push(node);
		}
		return items;
	}
	if (value !== null && typeof value === "object") {
		const obj: { [key: string]: ExcerptNode } = {};
		const inline = layouts[cursor.next++];
		if (inline !== undefined) INLINE.set(obj, inline);
		for (const [key, child] of Object.entries(value)) {
			obj[key] = revive(child, layouts, cursor);
		}
		return obj;
	}
	return value as ExcerptNode;
}

export function parseExcerpt(text: string): Excerpt {
	const fragment = isFragment(text);
	const source = fragment ? `{\n${text}\n}` : text;
	const json = toStrictJson(source);
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch (error) {
		throw new ExcerptSyntaxError(
			`Invalid JSON excerpt: ${(error as Error).message}`,
		);
	}
	return { root: revive(parsed, containerLayouts(source)), fragment };
}
