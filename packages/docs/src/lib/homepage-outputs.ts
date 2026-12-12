/**
 * The real output behind the four "Gram in practice" panels of the homepage:
 * each Playground link opened and compiled as the Playground would. Shared by
 * the homepage test and `bun run docs:examples --update`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadModuleGraph } from "@gram-lang/modules";
import {
	prepareViews,
	type RenderableCompilationResult,
} from "@gram-lang/renderer";
import { parseDatabaseYaml } from "../components/playground/database";
import { runPlaygroundPipeline } from "../components/playground/pipeline";
import {
	applyDatabasePatch,
	decodeShareHash,
	parseSharePayload,
} from "../components/playground/shareState";
import { createPlaygroundHost } from "../components/playground/vfsHost";
import { homepageCopy } from "../data/homepage-copy";
import { buildHomepagePlaygroundUrls } from "./homepage-playground";
import { matchExcerpt, type Mismatch, projectExcerpt } from "./json-excerpt";
import { needsAPerson } from "./doc-examples";
import { getPlaygroundDemoRegistry } from "./playground-url";

const DEFAULT_DB_TEXT = readFileSync(
	fileURLToPath(
		new URL("../components/playground/ingredients.yaml", import.meta.url),
	),
	"utf-8",
);

export const LANGS = ["en", "fr"] as const;
export type Lang = (typeof LANGS)[number];

/** Opens a homepage Playground link as the Playground would, and compiles it. */
export async function loadDemo(url: string) {
	const defaultDb = await parseDatabaseYaml(DEFAULT_DB_TEXT, "expected object");
	if (!defaultDb.ok) throw new Error("the default database does not parse");

	const decoded = await decodeShareHash(url.slice(url.indexOf("#")));
	if (decoded.kind !== "demo") throw new Error(`not a demo link: ${url}`);
	const rawJson = getPlaygroundDemoRegistry().get(decoded.id);
	if (!rawJson) throw new Error(`unknown demo: ${decoded.id}`);
	const state = parseSharePayload(JSON.parse(rawJson));
	if (!state) throw new Error(`unreadable demo: ${decoded.id}`);

	let db = defaultDb.database;
	if (state.database.kind === "raw") {
		const parsed = await parseDatabaseYaml(
			state.database.source,
			"expected object",
		);
		if (!parsed.ok) throw new Error(`demo database: ${decoded.id}`);
		db = parsed.database;
	} else if (state.database.kind === "patch") {
		db = applyDatabasePatch(db, state.database.patch);
	}

	const graph = await loadModuleGraph(
		state.entryFile,
		createPlaygroundHost(state.files),
	);
	const out = runPlaygroundPipeline(graph, {
		db,
		stock: new Set(state.stockedUris),
		compile: {},
		analyzer: {
			enableBakersMath: state.options.bakersMath,
			enableMassStandardization: state.options.massStandardization,
			enableYieldCalculation: state.options.yieldCalculation,
			enableNutritionalEstimation: state.options.nutritionEstimation,
		},
		scale: state.scale,
	});
	return { state, result: out.result };
}

/**
 * The run sheet of the schedule panel: served Saturday at 20:00 in Paris, with
 * the Playground's default settings and kitchen hours (08:00-22:00), planned
 * from a fixed "now" so the output never depends on the day the test runs.
 */
export function runSheetOf(result: RenderableCompilationResult, lang: Lang) {
	const sheet = prepareViews(
		result,
		{},
		{
			lang,
			kitchen: {
				timeZone: "Europe/Paris",
				availability: { daily: [{ start: "08:00", end: "22:00" }] },
				now: "2026-11-20T08:00:00Z",
			},
			serveAt: "2026-11-21T20:00",
		},
	).runSheet;
	if (!sheet) throw new Error("the schedule recipe has no run sheet");
	return sheet;
}

/** The JSON a reader sees: what `JSON.stringify` keeps of the output. */
export const asJson = (value: unknown): unknown =>
	JSON.parse(JSON.stringify(value));

/** The fields of `homepage-copy.ts` that show a JSON excerpt of a panel. */
export const HOMEPAGE_OUTPUTS = [
	"modulesOutput",
	"scheduleOutput",
	"scaleOutput",
	"nutritionOutput",
] as const;
export type HomepageOutput = (typeof HOMEPAGE_OUTPUTS)[number];

/** The real output a panel's excerpt shows, as the JSON a reader sees. */
export async function homepageOutput(
	field: HomepageOutput,
	lang: Lang,
): Promise<unknown> {
	const urls = buildHomepagePlaygroundUrls(lang, homepageCopy[lang]);
	const url = {
		modulesOutput: urls.modules,
		scheduleOutput: urls.schedule,
		scaleOutput: urls.scale,
		nutritionOutput: urls.nutrition,
	}[field];
	const { result } = await loadDemo(url);
	return asJson(field === "scheduleOutput" ? runSheetOf(result, lang) : result);
}

export interface HomepageOutputCheck {
	lang: Lang;
	field: HomepageOutput;
	/** `field (lang)`, for messages. */
	label: string;
	mismatches: Mismatch[];
	/** The excerpt rewritten with the real values. */
	updated: string;
}

/** Checks the four panels' excerpts, in both languages. */
export async function checkHomepageOutputs(): Promise<HomepageOutputCheck[]> {
	const checks: HomepageOutputCheck[] = [];
	for (const lang of LANGS) {
		for (const field of HOMEPAGE_OUTPUTS) {
			const excerpt = homepageCopy[lang][field];
			const actual = await homepageOutput(field, lang);
			checks.push({
				lang,
				field,
				label: `${field} (${lang})`,
				mismatches: matchExcerpt(excerpt, actual),
				updated: projectExcerpt(excerpt, actual),
			});
		}
	}
	return checks;
}

/**
 * `homepage-copy.ts` with the panels' excerpts rewritten from the real
 * output. An excerpt that changed shape (see `needsAPerson`), or that the
 * file does not hold exactly once as written, is left alone.
 */
export function updateHomepageCopy(
	text: string,
	checks: HomepageOutputCheck[],
): { text: string; skipped: HomepageOutputCheck[] } {
	const skipped: HomepageOutputCheck[] = [];
	let out = text;
	for (const check of checks) {
		if (check.mismatches.length === 0) continue;
		const old = `${check.field}: \`${homepageCopy[check.lang][check.field]}\``;
		const next = `${check.field}: \`${check.updated}\``;
		if (
			check.mismatches.some(needsAPerson) ||
			out.split(old).length !== 2 ||
			/`|\$\{|\\/.test(check.updated)
		) {
			skipped.push(check);
			continue;
		}
		out = out.replace(old, () => next);
	}
	return { text: out, skipped };
}

/** Where `homepage-copy.ts` is, for the update. */
export const HOMEPAGE_COPY_PATH = fileURLToPath(
	new URL("../data/homepage-copy.ts", import.meta.url),
);
