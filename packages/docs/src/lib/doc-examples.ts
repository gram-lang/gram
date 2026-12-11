/**
 * The examples of the docs, checked against the real output: the ```json
 * blocks (an output of the pipeline) and the rendered previews (```markdown,
 * ```md, ```text: a view of the recipe).
 *
 * Every such block of `docs/` and `fr/docs/` (the blog aside) is either
 * checked or marked unchecked:
 *
 * - `from="crepes" stage="compiled"`: the output of the ```gram block with
 *   `id="crepes"` on the same page, or of a file of `public/` when `from`
 *   holds a `/` (`examples/lemon-tart/lemon-tart.gram`, with its imports).
 *   `path="sections.0"` picks a part of the output; `*` takes every element
 *   of an array. A block of several values (one per line), or a path with
 *   `*`, shows some of the elements of an array, in order.
 * - `from="crepes" view="recipe"`: a preview, a slice of the view of the
 *   renderer's registry in the format the block's language names (`...` alone
 *   on a line between slices, see `text-excerpt.ts`). Any other attribute
 *   named after a setting of the registry (`miseEnPlace="upfront"`) is passed
 *   on to the view, in the page's language. `find="2026-10-15/2026-10-19"`
 *   (with `mealTimes="12:30,20:00"`) shows, in place of a view that needs a
 *   run sheet, the serving times `gram plan --find` lists.
 * - A source on several files of the page: the entry block carries `id`, each
 *   other ```gram block `in="<id>"` and its path as `title="bases/x.gram"`.
 * - `check="off" reason="..."`: not an output (a shape written by hand, an
 *   old form, the output of another tool).
 *
 * Stages: `ast` (`getAST`), `compiled` (`compile`, after composition),
 * `analyzed` (with the Playground's default settings), `plan` (the run sheet
 * of `gram plan --format json`). The kitchen, for a stage or a view: `serve`
 * (`--serve`), `tz`, `now`, `available` (`--available` entries, separated by
 * spaces), `stock` (`--stock` paths, relative to the entry, separated by
 * spaces). The ingredient database is always the Playground's.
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
	type AnySetting,
	DEFAULT_RECIPE_SETTINGS,
	describeServeTimes,
	FORMAT_DEFINITIONS,
	FORMATS,
	type Format,
	getView,
	type KitchenContext,
	prepareViews,
	type RecipeSettings,
	recipeSettingsToAnalyzerOptions,
	SETTINGS,
	type ViewDefinition,
	type ViewSettings,
	views,
} from "@gram-lang/renderer";
import {
	type Availability,
	isCalendarDate,
	parseAvailability,
	parseLocalDateTime,
	parseMealTimes,
} from "@gram-lang/scheduler";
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
import { matchText, projectText, type TextMismatch } from "./text-excerpt";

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

/** The root of the repository: READMEs are named relative to it. */
export const REPO_ROOT = fileURLToPath(
	new URL("../../../../", import.meta.url),
);

/**
 * The READMEs whose `gram` commands and `@gram-lang/*` imports are checked
 * as those of the docs. Forgejo, GitHub and npm read only the first word
 * after the opening backticks, so `check="off"` and `deprecated="..."` stay
 * invisible there.
 */
export const READMES = [
	"README.md",
	"packages/analyzer/README.md",
	"packages/cli/README.md",
	"packages/docs/README.md",
	"packages/format/README.md",
	"packages/i18n/README.md",
	"packages/kitchen/README.md",
	"packages/language-server/README.md",
	"packages/modules/README.md",
	"packages/parser/README.md",
	"packages/renderer/README.md",
	"packages/scheduler/README.md",
	"packages/vscode-extension/README.md",
] as const;

/** The text of a README of `READMES`. */
export function readReadme(readme: string): string {
	return readFileSync(join(REPO_ROOT, readme), "utf-8");
}

/** The pages of `docs/` and `fr/docs/` (the blog aside), relative to `CONTENT_DIR`. */
export function docPages(): { page: string; lang: Lang }[] {
	return PAGE_ROOTS.flatMap(({ dir, lang }) =>
		listPages(join(CONTENT_DIR, dir)).map((rel) => ({
			page: `${dir}/${rel}`,
			lang,
		})),
	);
}

export const STAGES = ["ast", "compiled", "analyzed", "plan"] as const;
export type Stage = (typeof STAGES)[number];

/** Defaults of the `plan` stage, so the output never depends on the day. */
export const PLAN_DEFAULTS = {
	tz: "Europe/Paris",
	now: "2026-01-01T08:00:00Z",
	/** The Playground's kitchen hours. */
	availability: { daily: [{ start: "08:00", end: "22:00" }] },
};

/**
 * The languages of a preview block: those of the formats a screen shows as
 * code (`markdown`, `text`), and `md`, the short name of Markdown.
 */
const PREVIEW_LANGS: ReadonlyMap<string, Format> = (() => {
	const langs = new Map<string, Format>();
	for (const format of FORMATS) {
		const { display, language } = FORMAT_DEFINITIONS[format];
		if (display === "code" && language) langs.set(language, format);
	}
	if (langs.has("markdown")) langs.set("md", "markdown");
	return langs;
})();

export type ExampleKind = "json" | "preview";

/** What a block of the docs shows, by its language; `undefined`: not an example. */
export function exampleKind(lang: string): ExampleKind | undefined {
	if (lang === "json") return "json";
	if (PREVIEW_LANGS.has(lang)) return "preview";
	return undefined;
}

export interface DocExample {
	/** The page, relative to `src/content/docs`. */
	page: string;
	lang: Lang;
	kind: ExampleKind;
	fence: Fence;
	/** `page:line`, for messages. */
	label: string;
}

export type Verdict =
	| { status: "off"; reason: string }
	| { status: "error"; message: string }
	| {
			status: "checked";
			mismatches: (Mismatch | TextMismatch)[];
			/**
			 * The block's body rewritten with the real values; `null` when
			 * `--update` must leave it to a person (a shown key left the output,
			 * a slice cannot be found again).
			 */
			updated: string | null;
	  };

/** Every example block of the docs (JSON and previews), page by page. */
export function collectExamples(): DocExample[] {
	const examples: DocExample[] = [];
	for (const { page, lang } of docPages()) {
		const text = readFileSync(join(CONTENT_DIR, page), "utf-8");
		for (const fence of extractFences(text)) {
			const kind = exampleKind(fence.lang);
			if (!kind) continue;
			examples.push({
				page,
				lang,
				kind,
				fence,
				label: `${page}:${fence.line}`,
			});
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

interface Source {
	/** The entry's URI. */
	entry: string;
	/** Every file it may import, by URI. */
	files: Record<string, string>;
}

/**
 * The source `from` names: a file of `public/` with its folder, or the
 * ```gram block of the page with that `id`, with the blocks that carry
 * `in="<id>"` as the files it imports (their `title` is their path, E6).
 */
function resolveSource(from: string, pageFences: Fence[]): Source {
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
	const files: Record<string, string> = { [entry]: `${sources[0]!.body}\n` };
	for (const fence of pageFences) {
		if (fence.lang !== "gram" || fence.attrs.in !== from) continue;
		const path = fence.attrs.title;
		if (!path) {
			throw new ExampleError(
				`a \`\`\`gram block with in="${from}" needs its path as title="..."`,
			);
		}
		const uri = `/${path.replace(/^\.?\//, "")}`;
		if (uri in files) {
			throw new ExampleError(`in="${from}": several blocks are ${path}`);
		}
		files[uri] = `${fence.body}\n`;
	}
	return { entry, files };
}

/** The kitchen a block names, as `gram plan`'s flags write it. */
function kitchenOf(attrs: Record<string, string>): {
	kitchen: KitchenContext;
	serveAt?: string;
} {
	let availability: Availability = PLAN_DEFAULTS.availability;
	const entries = words(attrs.available);
	if (entries.length > 0) {
		const parsed = parseAvailability(entries);
		if (!parsed.ok) {
			throw new ExampleError(
				`available="${attrs.available}": "${parsed.part}" is not like 08:00-22:00, sat=09:00-23:00 or 2026-10-09=none`,
			);
		}
		availability = parsed.availability;
	}
	const kitchen: KitchenContext = {
		timeZone: attrs.tz ?? PLAN_DEFAULTS.tz,
		availability,
		now: attrs.now ?? PLAN_DEFAULTS.now,
	};
	if (attrs.serve === undefined) return { kitchen };
	return { kitchen, serveAt: localDateTime("serve", attrs.serve) };
}

/** A local date and time, as `--serve` takes it ("2026-10-17 20:00"). */
function localDateTime(name: string, text: string): string {
	const parsed = parseLocalDateTime(text);
	if (!parsed.ok) {
		throw new ExampleError(
			`${name}="${text}": expected a local date and time like "2026-10-17 20:00"`,
		);
	}
	return parsed.local;
}

/** The values of an attribute that holds several, separated by spaces. */
const words = (value: string | undefined): string[] =>
	value?.trim() ? value.trim().split(/\s+/) : [];

/**
 * The URIs `stock` names: `@use` paths relative to the entry, as `--stock`
 * takes them relative to the folder of the recipe.
 */
function stockOf(attrs: Record<string, string>, source: Source): Set<string> {
	const host = createMemoryHost(source.files);
	return new Set(
		words(attrs.stock).map((path) => host.resolve(path, source.entry)),
	);
}

/** The source through the pipeline, as the Playground runs it. */
async function runPipeline(
	source: Source,
	attrs: Record<string, string>,
	recipe?: RecipeSettings,
) {
	const graph: ModuleGraph = await loadModuleGraph(
		source.entry,
		createMemoryHost(source.files),
	);
	const stock = stockOf(attrs, source);
	const run = compileComposedGraph(graph, {
		db: await playgroundDb(),
		compile: {},
		stock,
		...(recipe && { analyzer: recipeSettingsToAnalyzerOptions(recipe) }),
	});
	for (const uri of stock) {
		if (!run.usedStock.has(uri)) {
			throw new ExampleError(
				`stock="${attrs.stock}": ${uri.slice(1)} is not a @use of the recipe`,
			);
		}
	}
	return run;
}

/** The output of a stage, as the JSON a reader would see. */
async function runStage(
	stage: Stage,
	source: Source,
	attrs: Record<string, string>,
	lang: Lang,
): Promise<unknown> {
	if (stage === "ast") return getAST(source.files[source.entry]!);

	const run = await runPipeline(
		source,
		attrs,
		stage === "analyzed" ? DEFAULT_RECIPE_SETTINGS : undefined,
	);
	if (stage === "compiled") return run.compiled;
	if (stage === "analyzed") return run.analyzed?.result;

	const sheet = prepareViews(
		run.compiled,
		{},
		{ lang, ...kitchenOf(attrs) },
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

/** What Expressive Code reads on a block, and the checker leaves alone. */
const DISPLAY_ATTRS = ["title"];
/** The kitchen of a run sheet: serving time, zone, present, hours, stock. */
const KITCHEN_ATTRS = ["serve", "tz", "now", "available", "stock"];
/** The attributes each kind of checked block may carry, settings aside. */
const KNOWN_ATTRS: Record<ExampleKind, readonly string[]> = {
	json: ["from", "stage", "path", ...KITCHEN_ATTRS, ...DISPLAY_ATTRS],
	preview: [
		"from",
		"view",
		"find",
		"mealTimes",
		...KITCHEN_ATTRS,
		...DISPLAY_ATTRS,
	],
};

/** What a preview block asks of the renderer. */
export interface PreviewRequest {
	view: ViewDefinition;
	format: Format;
	/** The view settings written on the block, read by their descriptors. */
	viewSettings: Record<string, string | boolean>;
	/** The recipe settings (the analysis) written on the block. */
	recipeSettings: Record<string, string | boolean>;
}

/** The value of a setting written as an attribute, or an error. */
function settingValue(setting: AnySetting, raw: string): string | boolean {
	const value =
		setting.type === "flag"
			? raw === "true"
				? true
				: raw === "false"
					? false
					: raw
			: raw;
	if (!setting.accepts(value)) {
		const expected =
			setting.type === "flag" ? "true, false" : setting.values.join(", ");
		throw new ExampleError(
			`${setting.key}="${raw}": expected one of ${expected}`,
		);
	}
	return value;
}

/**
 * The view, format and settings of a preview block. The format is the one
 * the block's language names; every name comes from the renderer's
 * registries, so a view, a format or a setting added there is known here.
 */
export function previewRequest(fence: Fence): PreviewRequest {
	const { attrs } = fence;
	const format = PREVIEW_LANGS.get(fence.lang);
	if (!format) {
		throw new ExampleError(`\`\`\`${fence.lang} is not a preview`);
	}
	const view = getView(attrs.view ?? "");
	if (!view) {
		throw new ExampleError(
			`view="${attrs.view ?? ""}": expected one of ${views.map((v) => v.id).join(", ")}`,
		);
	}
	if (!view.formats.includes(format)) {
		throw new ExampleError(
			`the ${view.id} view has no ${format} format (${view.formats.join(", ")})`,
		);
	}
	const request: PreviewRequest = {
		view,
		format,
		viewSettings: {},
		recipeSettings: {},
	};
	for (const [name, raw] of Object.entries(attrs)) {
		if (KNOWN_ATTRS.preview.includes(name)) continue;
		const setting = SETTINGS.find((s) => s.key === name);
		if (!setting) throw unknownAttribute(name, "preview");
		if (
			setting.kind === "view" &&
			!(view.honors as readonly string[]).includes(setting.key)
		) {
			throw new ExampleError(
				`${name}="${raw}": the ${view.id} view does not read this setting`,
			);
		}
		const group =
			setting.kind === "view" ? request.viewSettings : request.recipeSettings;
		group[setting.key] = settingValue(setting, raw);
	}
	return request;
}

function unknownAttribute(name: string, kind: ExampleKind): ExampleError {
	const known = [...KNOWN_ATTRS[kind]];
	if (kind === "preview") known.push(...SETTINGS.map((s) => s.key));
	return new ExampleError(
		`unknown attribute "${name}": expected one of ${known.join(", ")}`,
	);
}

/** Checks one block against the real output. */
export async function checkExample(
	example: DocExample,
	pageFences: Fence[],
): Promise<Verdict> {
	const { attrs } = example.fence;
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
			const what = example.kind === "json" ? 'stage="..."' : 'view="..."';
			throw new ExampleError(
				`unclassified: add from="..." ${what} or check="off" reason="..."`,
			);
		}
		return example.kind === "json"
			? await checkJson(example, pageFences)
			: await checkPreview(example, pageFences);
	} catch (error) {
		return {
			status: "error",
			message: error instanceof Error ? error.message : String(error),
		};
	}
}

/** A ```json block: an excerpt of a stage's output. */
async function checkJson(
	example: DocExample,
	pageFences: Fence[],
): Promise<Verdict> {
	const { attrs, body } = example.fence;
	for (const name of Object.keys(attrs)) {
		if (!KNOWN_ATTRS.json.includes(name)) throw unknownAttribute(name, "json");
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
		return jsonVerdict(
			matchExcerpt(excerpt, actual),
			printExcerpt(projectTree(excerpt, actual)),
		);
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
	return jsonVerdict(
		matchExcerpt(excerpt, actual),
		projected
			.filter((item) => item !== OMIT)
			.map((item) => printExcerpt({ root: item, fragment: false }))
			.join("\n"),
	);
}

/** A JSON block's verdict: rewritten, unless it changed shape. */
const jsonVerdict = (mismatches: Mismatch[], updated: string): Verdict => ({
	status: "checked",
	mismatches,
	updated: mismatches.some(needsAPerson) ? null : updated,
});

/** A preview block: a slice of a view's output (E2, E4). */
async function checkPreview(
	example: DocExample,
	pageFences: Fence[],
): Promise<Verdict> {
	const { body } = example.fence;
	const actual = await previewOutput(example, pageFences);
	return {
		status: "checked",
		mismatches: matchText(body, actual),
		updated: projectText(body, actual),
	};
}

/** The output a preview block shows, whole. */
export async function previewOutput(
	example: DocExample,
	pageFences: Fence[],
): Promise<string> {
	const { attrs } = example.fence;
	const request = previewRequest(example.fence);
	const source = resolveSource(attrs.from ?? "", pageFences);
	const run = await runPipeline(source, attrs, {
		...DEFAULT_RECIPE_SETTINGS,
		...request.recipeSettings,
	} as RecipeSettings);
	const { kitchen, serveAt } = kitchenOf(attrs);
	const input = prepareViews(
		run.analyzed?.result ?? run.compiled,
		request.viewSettings as Partial<ViewSettings>,
		{ lang: example.lang, kitchen, ...(serveAt && { serveAt }) },
	);
	if (attrs.find !== undefined) return serveTimes(request, attrs, input, run);
	if (attrs.mealTimes !== undefined) {
		throw new ExampleError('mealTimes="..." goes with find="..."');
	}
	const text = request.view.render(input, request.format, {
		lang: example.lang,
	});
	if (text === null) {
		throw new ExampleError(`the ${request.view.id} view has nothing to show`);
	}
	return text;
}

/**
 * The serving times `gram plan --find <from>/<to>` lists, one per line, in
 * place of a view that needs a run sheet.
 */
function serveTimes(
	request: PreviewRequest,
	attrs: Record<string, string>,
	input: ReturnType<typeof prepareViews>,
	run: Awaited<ReturnType<typeof runPipeline>>,
): string {
	if (!request.view.needs.includes("runSheet")) {
		throw new ExampleError(
			`find="...": the ${request.view.id} view is not a plan`,
		);
	}
	if (attrs.serve !== undefined) {
		throw new ExampleError(
			'find="..." looks for the serving time: no serve="..."',
		);
	}
	const bounds = (attrs.find ?? "").split("/");
	if (bounds.length !== 2) {
		throw new ExampleError(
			`find="${attrs.find}": expected a start and an end, "2026-10-15/2026-10-19"`,
		);
	}
	const [from, to] = bounds.map((bound) =>
		isCalendarDate(bound) ? bound : localDateTime("find", bound),
	) as [string, string];
	let mealTimes: string[] | undefined;
	if (attrs.mealTimes !== undefined) {
		const parsed = parseMealTimes(attrs.mealTimes.split(","));
		if (!parsed.ok) {
			throw new ExampleError(
				`mealTimes="${attrs.mealTimes}": "${parsed.part}" is not a time like 12:30`,
			);
		}
		mealTimes = parsed.times;
	}
	const search = input.findServeTimes({
		from,
		to,
		...(mealTimes && { mealTimes }),
	});
	if (!search) throw new ExampleError("the recipe has nothing to plan");
	return describeServeTimes(search, run.compiled, {
		from,
		to,
		timeZone: input.projection?.context.timeZone ?? PLAN_DEFAULTS.tz,
		hourCycle: input.hourCycle,
		lang: input.lang,
	}).join("\n");
}

export interface PageReport {
	page: string;
	results: { example: DocExample; verdict: Verdict }[];
}

/** Checks every example block of the docs, grouped by page. */
export async function checkAllExamples(): Promise<PageReport[]> {
	const byPage = new Map<string, DocExample[]>();
	for (const example of collectExamples()) {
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
 * `--update` cannot settle (`updated: null`) is not rewritten. Returns the
 * new text and the blocks left alone.
 */
export function updatePage(
	text: string,
	results: PageReport["results"],
): { text: string; skipped: DocExample[] } {
	const skipped: DocExample[] = [];
	let out = text;
	// From the bottom up, so the line numbers above stay right.
	const ordered = [...results].sort(
		(a, b) => b.example.fence.start - a.example.fence.start,
	);
	for (const { example, verdict } of ordered) {
		if (verdict.status !== "checked" || verdict.mismatches.length === 0) {
			continue;
		}
		if (verdict.updated === null) {
			skipped.push(example);
			continue;
		}
		out = replaceFenceBody(out, example.fence, verdict.updated);
	}
	return { text: out, skipped };
}
