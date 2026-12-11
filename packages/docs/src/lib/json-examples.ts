/**
 * The JSON blocks of the docs, checked against the real output.
 *
 * Every ```json block of `docs/` and `fr/docs/` (the blog aside) is either
 * checked or marked unchecked:
 *
 * - `from="crepes" stage="compiled"`: the output of the ```gram block with
 *   `id="crepes"` on the same page, or of a file of `public/` when `from`
 *   holds a `/` (`examples/lemon-tart/lemon-tart.gram`, with its imports).
 *   `path="sections.0"` picks a part of the output; `*` takes every element
 *   of an array. A block of several values (one per line), or a path with
 *   `*`, shows some of the elements of an array, in order.
 * - `check="off" reason="..."`: not an output (a shape written by hand, an
 *   old form, the output of another tool).
 *
 * Stages: `ast` (`getAST`), `compiled` (`compile`, after composition),
 * `analyzed` (with the Playground's default settings), `plan` (the run sheet
 * of `gram plan --format json`, options `serve`, `tz`, `now`). The ingredient
 * database is always the Playground's.
 */
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { IngredientData } from "@gram-lang/analyzer";
import {
	compileComposedGraph,
	createMemoryHost,
	loadModuleGraph,
	type ModuleGraph,
} from "@gram-lang/modules";
import { getAST } from "@gram-lang/parser";
import {
	DEFAULT_RECIPE_SETTINGS,
	prepareViews,
	recipeSettingsToAnalyzerOptions,
} from "@gram-lang/renderer";
import { parseDatabaseYaml } from "../components/playground/database";
import {
	type Excerpt,
	type ExcerptNode,
	extractFences,
	type Fence,
	listPages,
	type Mismatch,
	matchExcerpt,
	OMIT,
	parseExcerpt,
	printExcerpt,
	projectTree,
	replaceFenceBody,
} from "./json-excerpt";

/** `src/content/docs`: pages are named relative to it. */
export const CONTENT_DIR = fileURLToPath(
	new URL("../content/docs", import.meta.url),
);
/** Where `from` paths with a `/` are read. */
export const PUBLIC_DIR = fileURLToPath(
	new URL("../../public", import.meta.url),
);

const PAGE_ROOTS = [
	{ dir: "docs", lang: "en" },
	{ dir: "fr/docs", lang: "fr" },
] as const;

export type Lang = (typeof PAGE_ROOTS)[number]["lang"];

export const STAGES = ["ast", "compiled", "analyzed", "plan"] as const;
export type Stage = (typeof STAGES)[number];

/** Defaults of the `plan` stage, so the output never depends on the day. */
export const PLAN_DEFAULTS = {
	tz: "Europe/Paris",
	now: "2026-01-01T08:00:00Z",
	/** The Playground's kitchen hours. */
	availability: { daily: [{ start: "08:00", end: "22:00" }] },
};

export interface JsonExample {
	/** The page, relative to `src/content/docs`. */
	page: string;
	lang: Lang;
	fence: Fence;
	/** `page:line`, for messages. */
	label: string;
}

export type Verdict =
	| { status: "off"; reason: string }
	| { status: "error"; message: string }
	| {
			status: "checked";
			mismatches: Mismatch[];
			/** The block's body rewritten with the real values. */
			updated: string;
	  };

/** Every ```json block of the docs, page by page. */
export function collectJsonExamples(): JsonExample[] {
	const examples: JsonExample[] = [];
	for (const { dir, lang } of PAGE_ROOTS) {
		for (const rel of listPages(join(CONTENT_DIR, dir))) {
			const page = `${dir}/${rel}`;
			const text = readFileSync(join(CONTENT_DIR, page), "utf-8");
			for (const fence of extractFences(text)) {
				if (fence.lang !== "json") continue;
				examples.push({ page, lang, fence, label: `${page}:${fence.line}` });
			}
		}
	}
	return examples;
}

let defaultDb: Promise<Record<string, IngredientData>> | undefined;

/** The Playground's ingredient database (decision D10). */
function playgroundDb() {
	defaultDb ??= parseDatabaseYaml(
		readFileSync(
			fileURLToPath(
				new URL("../components/playground/ingredients.yaml", import.meta.url),
			),
			"utf-8",
		),
		"expected object",
	).then((parsed) => {
		if (!parsed.ok) throw new Error("the Playground database does not parse");
		return parsed.database;
	});
	return defaultDb;
}

class ExampleError extends Error {}

/** Every `.gram` file under `dir`, keyed `/relative/path.gram`. */
function readGramTree(dir: string): Record<string, string> {
	const files: Record<string, string> = {};
	const walk = (current: string) => {
		for (const entry of readdirSync(current, { withFileTypes: true })) {
			const full = join(current, entry.name);
			if (entry.isDirectory()) walk(full);
			else if (entry.name.endsWith(".gram")) {
				files[`/${relative(dir, full)}`] = readFileSync(full, "utf-8");
			}
		}
	};
	walk(dir);
	return files;
}

/** The source `from` names: the entry's URI and every file it may import. */
function resolveSource(
	from: string,
	pageFences: Fence[],
): { entry: string; files: Record<string, string> } {
	if (from.includes("/")) {
		const path = join(PUBLIC_DIR, from);
		const dir = dirname(path);
		const files = readGramTree(dir);
		const entry = `/${basename(path)}`;
		if (!(entry in files)) {
			throw new ExampleError(`from="${from}": no such file in public/`);
		}
		return { entry, files };
	}
	const sources = pageFences.filter(
		(f) => f.lang === "gram" && f.attrs.id === from,
	);
	if (sources.length === 0) {
		throw new ExampleError(
			`from="${from}": no \`\`\`gram block with id="${from}" on the page`,
		);
	}
	if (sources.length > 1) {
		throw new ExampleError(`id="${from}" is used by several blocks`);
	}
	const entry = `/${from}.gram`;
	return { entry, files: { [entry]: `${sources[0]!.body}\n` } };
}

/** The output of a stage, as the JSON a reader would see. */
async function runStage(
	stage: Stage,
	source: { entry: string; files: Record<string, string> },
	attrs: Record<string, string>,
	lang: Lang,
): Promise<unknown> {
	if (stage === "ast") return getAST(source.files[source.entry]!);

	const graph: ModuleGraph = await loadModuleGraph(
		source.entry,
		createMemoryHost(source.files),
	);
	const db = await playgroundDb();
	const run = compileComposedGraph(graph, {
		db,
		compile: {},
		...(stage === "analyzed" && {
			analyzer: recipeSettingsToAnalyzerOptions(DEFAULT_RECIPE_SETTINGS),
		}),
	});
	if (stage === "compiled") return run.compiled;
	if (stage === "analyzed") return run.analyzed?.result;

	const sheet = prepareViews(
		run.compiled,
		{},
		{
			lang,
			kitchen: {
				timeZone: attrs.tz ?? PLAN_DEFAULTS.tz,
				availability: PLAN_DEFAULTS.availability,
				now: attrs.now ?? PLAN_DEFAULTS.now,
			},
			...(attrs.serve !== undefined && { serveAt: attrs.serve }),
		},
	).runSheet;
	if (!sheet) throw new ExampleError("the recipe has no run sheet");
	return sheet;
}

/**
 * The part of `value` that `path` names. With `*`, every element of an array
 * at that point, flattened: the result is then a list.
 */
export function selectPath(value: unknown, path: string): unknown {
	let current: unknown[] = [value];
	for (const segment of path.split(".")) {
		const next: unknown[] = [];
		for (const node of current) {
			if (segment === "*") {
				if (!Array.isArray(node)) {
					throw new ExampleError(`path="${path}": "*" on a non-array`);
				}
				next.push(...node);
			} else if (node !== null && typeof node === "object") {
				const key = Array.isArray(node) ? Number(segment) : segment;
				if (!(key in node)) {
					throw new ExampleError(
						`path="${path}": no "${segment}" in the output`,
					);
				}
				next.push((node as Record<string | number, unknown>)[key]);
			} else {
				throw new ExampleError(`path="${path}": "${segment}" on a leaf`);
			}
		}
		current = next;
	}
	return path.split(".").includes("*") ? current : current[0];
}

/**
 * The top-level values of a block, in order (a block may show several, one
 * per line, like the tokens of a step).
 */
export function splitValues(text: string): string[] {
	// A `"key": value` fragment is the body of one object.
	if (/^\s*"(?:[^"\\]|\\.)*"\s*:/.test(text)) return [text.trim()];
	const values: string[] = [];
	let depth = 0;
	let start = -1;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i]!;
		if (ch === '"') {
			i++;
			while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
			continue;
		}
		if (/\s/.test(ch) && depth === 0) continue;
		if (start < 0) start = i;
		if (ch === "{" || ch === "[") depth++;
		else if (ch === "}" || ch === "]") {
			depth--;
			if (depth === 0) {
				values.push(text.slice(start, i + 1));
				start = -1;
			}
		}
	}
	if (start >= 0) values.push(text.slice(start).trim());
	return values;
}

/** The output a block's `from`, `stage` and `path` name. */
export async function exampleOutput(
	attrs: Record<string, string>,
	pageFences: Fence[],
	lang: Lang,
): Promise<unknown> {
	const stage = attrs.stage as Stage;
	if (!STAGES.includes(stage)) {
		throw new ExampleError(
			`stage="${attrs.stage ?? ""}": expected one of ${STAGES.join(", ")}`,
		);
	}
	const source = resolveSource(attrs.from ?? "", pageFences);
	const output = await runStage(stage, source, attrs, lang);
	return attrs.path ? selectPath(output, attrs.path) : output;
}

/** Checks one block against the real output. */
export async function checkExample(
	example: JsonExample,
	pageFences: Fence[],
): Promise<Verdict> {
	const { attrs, body } = example.fence;
	try {
		if (attrs.check === "off") {
			if (!attrs.reason) {
				throw new ExampleError('check="off" needs a reason="..."');
			}
			return { status: "off", reason: attrs.reason };
		}
		if (attrs.check !== undefined) {
			throw new ExampleError(`check="${attrs.check}": only "off" is known`);
		}
		if (!attrs.from) {
			throw new ExampleError(
				'unclassified: add from="..." stage="..." or check="off" reason="..."',
			);
		}
		const actual = await exampleOutput(attrs, pageFences, example.lang);

		const values = splitValues(body);
		// Several values, a path with `*`, or one object set against an array:
		// some elements of that array, in order.
		const several =
			values.length > 1 ||
			(attrs.path ?? "").includes("*") ||
			(Array.isArray(actual) && !body.trimStart().startsWith("["));
		if (!several) {
			const excerpt = parseExcerpt(body);
			return {
				status: "checked",
				mismatches: matchExcerpt(excerpt, actual),
				updated: printExcerpt(projectTree(excerpt, actual)),
			};
		}
		// Several values: some elements of an array, in order.
		if (!Array.isArray(actual)) {
			throw new ExampleError(
				"a block of several values needs a path to an array",
			);
		}
		const items: ExcerptNode[] = [OMIT];
		for (const value of values) items.push(parseExcerpt(value).root, OMIT);
		const excerpt: Excerpt = { root: items, fragment: false };
		const projected = projectTree(excerpt, actual).root as ExcerptNode[];
		return {
			status: "checked",
			mismatches: matchExcerpt(excerpt, actual),
			updated: projected
				.filter((item) => item !== OMIT)
				.map((item) => printExcerpt({ root: item, fragment: false }))
				.join("\n"),
		};
	} catch (error) {
		return {
			status: "error",
			message: error instanceof Error ? error.message : String(error),
		};
	}
}

export interface PageReport {
	page: string;
	results: { example: JsonExample; verdict: Verdict }[];
}

/** Checks every JSON block of the docs, grouped by page. */
export async function checkAllExamples(): Promise<PageReport[]> {
	const byPage = new Map<string, JsonExample[]>();
	for (const example of collectJsonExamples()) {
		const list = byPage.get(example.page) ?? [];
		list.push(example);
		byPage.set(example.page, list);
	}
	const reports: PageReport[] = [];
	for (const [page, examples] of byPage) {
		const fences = extractFences(
			readFileSync(join(CONTENT_DIR, page), "utf-8"),
		);
		const results = [];
		for (const example of examples) {
			results.push({ example, verdict: await checkExample(example, fences) });
		}
		reports.push({ page, results });
	}
	return reports;
}

/**
 * A difference `--update` must not settle: a shown key that left the output
 * (renamed?), or a shown object or array that is now something else.
 */
export const needsAPerson = (m: Mismatch): boolean =>
	m.kind === "missing-key" ||
	(m.kind === "value" && m.expected !== null && typeof m.expected === "object");

/**
 * The page with its checked blocks rewritten from the real output. A block
 * that changed shape is not rewritten (see `needsAPerson`). Returns the new
 * text and the blocks left alone.
 */
export function updatePage(
	text: string,
	results: PageReport["results"],
): { text: string; skipped: JsonExample[] } {
	const skipped: JsonExample[] = [];
	let out = text;
	// From the bottom up, so the line numbers above stay right.
	const ordered = [...results].sort(
		(a, b) => b.example.fence.start - a.example.fence.start,
	);
	for (const { example, verdict } of ordered) {
		if (verdict.status !== "checked" || verdict.mismatches.length === 0) {
			continue;
		}
		if (verdict.mismatches.some(needsAPerson)) {
			skipped.push(example);
			continue;
		}
		out = replaceFenceBody(out, example.fence, verdict.updated);
	}
	return { text: out, skipped };
}
