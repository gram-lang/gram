/**
 * Pipeline benchmark: times each stage of the Gram pipeline on fixed fixtures.
 *
 * Measures the built packages (`dist/`), so run `bun run build` first.
 *
 *   bun run bench                         table of median / p95 per stage
 *   bun run bench --json > before.json    machine-readable run
 *   bun run bench --compare before.json   table with the delta to a saved run
 *   bun run bench --profile L --iterations 80 --warmup 10
 *
 * Profiles (`scripts/bench/fixtures/`): S (20 lines), M (90 lines), L (926
 * lines), and M-mod, a five-file diamond of `@use` imports with one `--stock`
 * module. They are the fixtures of the 1.6.1 audit; keep them unchanged, or a
 * run stops being comparable with older ones (add new profiles instead).
 *
 * No threshold: timings on a shared CI runner are too noisy to gate on. Two
 * consecutive local runs should agree within about 10 % on the medians of the
 * stages above 0.3 ms; below 0.1 ms (layout, runSheet, prepareViews on small
 * profiles) the timer resolution and the GC make swings of 20 to 40 % normal.
 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
	type AnalyzedCompilationResult,
	analyze,
	type IngredientData,
	validateIngredientDatabase,
} from "@gram-lang/analyzer";
import { formatGram } from "@gram-lang/format";
import { compile } from "@gram-lang/kitchen";
import {
	composeRecipe,
	createMemoryHost,
	finalizeComposed,
	loadModuleGraph,
} from "@gram-lang/modules";
import { lintDocument } from "@gram-lang/modules/lint";
import { getAST } from "@gram-lang/parser";
import { outputs, prepareViews, type ViewDefinition } from "@gram-lang/renderer";
import { layout, runSheet } from "@gram-lang/scheduler";

const ROOT = join(import.meta.dir, "..");
const FIXTURES = join(import.meta.dir, "bench", "fixtures");
const LANG = "fr";

interface Stat {
	median: number;
	p95: number;
}

interface ProfileReport {
	profile: string;
	info: Record<string, number | string>;
	stages: Record<string, Stat>;
}

interface BenchReport {
	bun: string;
	platform: string;
	warmup: number;
	iterations: number;
	dbSize: number;
	profiles: ProfileReport[];
}

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------

function argValue(name: string): string | undefined {
	const i = process.argv.indexOf(name);
	return i >= 0 ? process.argv[i + 1] : undefined;
}

function positiveInt(name: string, fallback: number): number {
	const raw = argValue(name);
	if (raw === undefined) return fallback;
	const n = Number(raw);
	if (!Number.isInteger(n) || n <= 0) {
		console.error(`${name} expects a positive integer, got "${raw}"`);
		process.exit(2);
	}
	return n;
}

const asJson = process.argv.includes("--json");
const compareTo = argValue("--compare");
const onlyProfile = argValue("--profile")?.toLowerCase();
const WARMUP = positiveInt("--warmup", 5);
const ITERATIONS = positiveInt("--iterations", 40);

// ---------------------------------------------------------------------------
// Timing
// ---------------------------------------------------------------------------

function stat(times: number[]): Stat {
	times.sort((a, b) => a - b);
	return {
		median: times[Math.floor(times.length / 2)] ?? 0,
		p95: times[Math.min(times.length - 1, Math.floor(times.length * 0.95))] ?? 0,
	};
}

function bench(fn: () => unknown): Stat {
	for (let i = 0; i < WARMUP; i++) fn();
	const times: number[] = [];
	for (let i = 0; i < ITERATIONS; i++) {
		const t0 = performance.now();
		fn();
		times.push(performance.now() - t0);
	}
	return stat(times);
}

async function benchAsync(fn: () => Promise<unknown>): Promise<Stat> {
	for (let i = 0; i < WARMUP; i++) await fn();
	const times: number[] = [];
	for (let i = 0; i < ITERATIONS; i++) {
		const t0 = performance.now();
		await fn();
		times.push(performance.now() - t0);
	}
	return stat(times);
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

// The playground's database: the realistic size for lint suggestions.
const { data: DB } = validateIngredientDatabase(
	Bun.YAML.parse(
		readFileSync(
			join(ROOT, "packages/docs/src/components/playground/ingredients.yaml"),
			"utf-8",
		),
	),
);

// Every view, from the registry: the benchmark never names one.
const htmlViews = outputs.filter(
	(o): o is ViewDefinition =>
		o.kind === "renderer" && (o as ViewDefinition).formats.includes("html"),
);

function readFixture(name: string): string {
	return readFileSync(join(FIXTURES, name), "utf-8");
}

// ---------------------------------------------------------------------------
// Single-file profiles
// ---------------------------------------------------------------------------

function runSingleProfile(profile: string, source: string): ProfileReport {
	const ast = getAST(source);
	const compiled = compile(ast);
	const analyzed = analyze(compiled, DB, { lang: LANG }).result;
	const schedule = compiled.tasks ? layout(compiled.tasks).schedule : null;

	const stages: Record<string, Stat> = {
		getAST: bench(() => getAST(source)),
		compile: bench(() => compile(ast)),
		layout: bench(() => compiled.tasks && layout(compiled.tasks)),
		runSheet: bench(
			() =>
				schedule &&
				compiled.tasks &&
				runSheet(schedule, {
					graph: compiled.tasks,
					title: compiled.title ?? undefined,
				}),
		),
		analyze: bench(() => analyze(compiled, DB, { lang: LANG })),
		formatGram: bench(() => formatGram(source)),
		lintDocument: bench(() =>
			lintDocument({
				uri: "file:///bench/recipe.gram",
				text: source,
				ast,
				compilation: analyzed,
				ingredientDB: DB,
			}),
		),
		prepareViews: bench(() => {
			const input = prepareViews(analyzed, {}, { lang: LANG });
			// The schedule and the run sheet are computed lazily: touch them.
			void input.schedule;
			void input.runSheet;
		}),
	};
	for (const view of htmlViews) {
		stages[`render:${view.id}`] = bench(() =>
			view.render(prepareViews(analyzed, {}, { lang: LANG }), "html"),
		);
	}

	return {
		profile,
		info: {
			lines: source.split("\n").length,
			steps: compiled.sections.reduce((n, s) => n + s.steps.length, 0),
			shoppingItems: compiled.shopping_list.length,
		},
		stages,
	};
}

// ---------------------------------------------------------------------------
// Multi-file profile: a diamond of imports (entry -> b, c -> d) plus a stock
// ---------------------------------------------------------------------------

async function runModProfile(): Promise<ProfileReport> {
	const files: Record<string, string> = {};
	for (const name of ["d", "b", "c", "stock", "entry"]) {
		files[`/bench/${name}.gram`] = readFixture(`mod/${name}.gram`);
	}
	const host = createMemoryHost(files);
	const entryUri = "/bench/entry.gram";
	const stock = new Set(["/bench/stock.gram"]);

	const graph = await loadModuleGraph(entryUri, host);
	let compiledInCompose = 0;
	const countingCache = new (class extends Map<
		string,
		AnalyzedCompilationResult
	> {
		override set(key: string, value: AnalyzedCompilationResult): this {
			compiledInCompose++;
			return super.set(key, value);
		}
	})();
	const composed = composeRecipe(graph, {
		db: DB,
		lang: LANG,
		cache: countingCache,
		stock,
	});
	const compiled = finalizeComposed(compile(composed.ast), composed);
	const db: Record<string, IngredientData> = {
		...composed.syntheticIngredients,
		...DB,
	};
	const analyzed = analyze(compiled, db, { lang: LANG }).result;
	const schedule = compiled.tasks ? layout(compiled.tasks).schedule : null;
	const warmCache = new Map<string, AnalyzedCompilationResult>();
	composeRecipe(graph, { db: DB, lang: LANG, cache: warmCache, stock });

	const stages: Record<string, Stat> = {
		loadModuleGraph: await benchAsync(() => loadModuleGraph(entryUri, host)),
		"composeRecipe (cold)": bench(() =>
			composeRecipe(graph, { db: DB, lang: LANG, stock }),
		),
		"composeRecipe (warm)": bench(() =>
			composeRecipe(graph, { db: DB, lang: LANG, cache: warmCache, stock }),
		),
		compile: bench(() => finalizeComposed(compile(composed.ast), composed)),
		layout: bench(() => compiled.tasks && layout(compiled.tasks)),
		runSheet: bench(
			() =>
				schedule &&
				compiled.tasks &&
				runSheet(schedule, {
					graph: compiled.tasks,
					title: compiled.title ?? undefined,
				}),
		),
		analyze: bench(() => analyze(compiled, db, { lang: LANG })),
		lintDocument: bench(() =>
			lintDocument({
				uri: entryUri,
				text: files[entryUri] ?? "",
				ast: graph.modules.get(entryUri)?.ast ?? getAST(files[entryUri] ?? ""),
				compilation: analyzed,
				moduleGraph: graph,
				ingredientDB: DB,
			}),
		),
		prepareViews: bench(() => {
			const input = prepareViews(analyzed, {}, { lang: LANG });
			void input.schedule;
			void input.runSheet;
		}),
	};

	return {
		profile: "M-mod",
		info: {
			files: graph.order.length,
			composedSections: composed.ast.children.length,
			compiledInCompose,
			warnings: compiled.warnings.length,
		},
		stages,
	};
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

function ms(n: number): string {
	return n.toFixed(3);
}

function delta(now: number, before: number | undefined): string {
	if (before === undefined || before === 0) return "";
	const pct = ((now - before) / before) * 100;
	return `${pct >= 0 ? "+" : ""}${pct.toFixed(1)} %`;
}

function printTable(report: BenchReport, baseline?: BenchReport): void {
	console.log(
		`Gram pipeline benchmark: Bun ${report.bun} ${report.platform}, ` +
			`warmup ${report.warmup}, ${report.iterations} iterations, ` +
			`database of ${report.dbSize} ingredients (times in ms)\n`,
	);
	for (const p of report.profiles) {
		const info = Object.entries(p.info)
			.map(([k, v]) => `${k} ${v}`)
			.join(", ");
		console.log(`Profile ${p.profile} (${info})`);
		const before = baseline?.profiles.find((b) => b.profile === p.profile);
		const rows = Object.entries(p.stages).map(([stage, s]) => {
			const b = before?.stages[stage];
			return [
				stage,
				ms(s.median),
				ms(s.p95),
				...(baseline ? [b ? ms(b.median) : "-", delta(s.median, b?.median)] : []),
			];
		});
		const header = [
			"stage",
			"median",
			"p95",
			...(baseline ? ["before", "delta"] : []),
		];
		const widths = header.map((h, i) =>
			Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)),
		);
		const line = (cells: string[]) =>
			`  ${cells
				.map((c, i) => (i === 0 ? c.padEnd(widths[i] ?? 0) : c.padStart(widths[i] ?? 0)))
				.join("  ")}`;
		console.log(line(header));
		for (const r of rows) console.log(line(r));
		console.log("");
	}
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const singles: [string, string][] = [
	["S", "s.gram"],
	["M", "m.gram"],
	["L", "l.gram"],
];

const profiles: ProfileReport[] = [];
for (const [name, file] of singles) {
	if (onlyProfile && onlyProfile !== name.toLowerCase()) continue;
	profiles.push(runSingleProfile(name, readFixture(file)));
}
if (!onlyProfile || onlyProfile === "m-mod") profiles.push(await runModProfile());

if (profiles.length === 0) {
	console.error(
		`Unknown profile "${onlyProfile}": expected one of S, M, L, M-mod.`,
	);
	process.exit(2);
}

const report: BenchReport = {
	bun: Bun.version,
	platform: `${process.platform} ${process.arch}`,
	warmup: WARMUP,
	iterations: ITERATIONS,
	dbSize: Object.keys(DB).length,
	profiles,
};

if (asJson) {
	console.log(JSON.stringify(report, null, 2));
} else {
	const baseline = compareTo
		? (JSON.parse(readFileSync(compareTo, "utf-8")) as BenchReport)
		: undefined;
	if (baseline) console.log(`Compared with ${basename(compareTo ?? "")}\n`);
	printTable(report, baseline);
}
