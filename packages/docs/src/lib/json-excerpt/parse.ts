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

function revive(value: unknown): ExcerptNode {
	if (typeof value === "string") return SENTINELS[value] ?? value;
	if (Array.isArray(value)) {
		const items: ExcerptNode[] = [];
		for (const item of value) {
			const node = revive(item);
			// Consecutive `// ...` lines mean the same thing as one.
			if (node === OMIT && items[items.length - 1] === OMIT) continue;
			items.push(node);
		}
		return items;
	}
	if (value !== null && typeof value === "object") {
		const obj: { [key: string]: ExcerptNode } = {};
		for (const [key, child] of Object.entries(value)) obj[key] = revive(child);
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
	return { root: revive(parsed), fragment };
}
