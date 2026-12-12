/**
 * Code fences of a Markdown or MDX page, with the attributes written after the
 * language (`json from="crepes" stage="compiled"`). Expressive Code keeps
 * `key="value"` attributes it does not know without showing them, so they can
 * carry what the checker needs.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";

export interface Fence {
	/** The language after the opening fence (`json`, `gram`), or "". */
	lang: string;
	/** Everything after the language, as written. */
	meta: string;
	/** The `key="value"` attributes of `meta`. */
	attrs: Record<string, string>;
	/** Line of the opening fence, from 1. */
	line: number;
	/** Indentation of the opening fence (a fence inside a list item). */
	indent: string;
	/** Index of the first body line in the page's lines. */
	start: number;
	/** Index of the closing fence in the page's lines. */
	end: number;
	/** The body, without the fence's indentation. */
	body: string;
}

const OPEN_RE = /^(\s*)(`{3,}|~{3,})\s*([^\s`{]*)\s*(.*)$/;
const ATTR_RE = /([A-Za-z][\w-]*)=(?:"([^"]*)"|'([^']*)'|([^\s"']+))/g;

/** The `key="value"`, `key='value'` and `key=value` attributes of a meta string. */
export function parseFenceMeta(meta: string): Record<string, string> {
	const attrs: Record<string, string> = {};
	for (const match of meta.matchAll(ATTR_RE)) {
		attrs[match[1]!] = match[2] ?? match[3] ?? match[4] ?? "";
	}
	return attrs;
}

function dedent(line: string, indent: string): string {
	if (line.startsWith(indent)) return line.slice(indent.length);
	return line.trimStart();
}

/**
 * Every fence of a page, outermost only: a fence shown inside a longer one
 * (```` ```gram ```` inside ````` ````md `````) is part of its body.
 */
export function extractFences(text: string): Fence[] {
	const lines = text.split("\n");
	const fences: Fence[] = [];
	for (let i = 0; i < lines.length; i++) {
		const open = OPEN_RE.exec(lines[i]!);
		if (!open) continue;
		const [, indent = "", marker = "", lang = "", meta = ""] = open;
		const close = new RegExp(
			`^\\s*${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`,
		);
		let end = i + 1;
		while (end < lines.length && !close.test(lines[end]!)) end++;
		const body = lines
			.slice(i + 1, end)
			.map((line) => dedent(line, indent))
			.join("\n");
		fences.push({
			lang,
			meta: meta.trim(),
			attrs: parseFenceMeta(meta),
			line: i + 1,
			indent,
			start: i + 1,
			end,
			body,
		});
		i = end;
	}
	return fences;
}

/** The page with the body of `fence` replaced, at the fence's indentation. */
export function replaceFenceBody(
	text: string,
	fence: Fence,
	body: string,
): string {
	const lines = text.split("\n");
	const indented = body
		.split("\n")
		.map((line) => (line.length > 0 ? `${fence.indent}${line}` : line));
	lines.splice(fence.start, fence.end - fence.start, ...indented);
	return lines.join("\n");
}

/** The `.md` and `.mdx` pages under `root`, sorted, as paths relative to it. */
export function listPages(root: string, exclude: string[] = []): string[] {
	const pages: string[] = [];
	const walk = (dir: string, rel: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = rel ? `${rel}/${entry.name}` : entry.name;
			if (exclude.includes(path)) continue;
			if (entry.isDirectory()) walk(join(dir, entry.name), path);
			else if (/\.mdx?$/.test(entry.name)) pages.push(path);
		}
	};
	walk(root, "");
	return pages.sort();
}
