import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatNumber } from "@gram-lang/i18n";
import { loadModuleGraph } from "@gram-lang/modules";
import {
	describeRunSheet,
	prepareViews,
	type RenderableCompilationResult,
	toText,
} from "@gram-lang/renderer";
import { parseDatabaseYaml } from "../components/playground/database";
import { TIMED_VIEW_ID } from "../components/playground/outputs";
import { runPlaygroundPipeline } from "../components/playground/pipeline";
import {
	applyDatabasePatch,
	decodeShareHash,
	parseSharePayload,
} from "../components/playground/shareState";
import { createPlaygroundHost } from "../components/playground/vfsHost";
import { homepageCopy } from "../data/homepage-copy";
import {
	homepagePreviews,
	type PreviewSegment,
} from "../data/homepage-previews";
import { buildHomepagePlaygroundUrls } from "./homepage-playground";
import { matchExcerpt } from "./json-excerpt";
import { getPlaygroundDemoRegistry } from "./playground-url";

const DEFAULT_DB_TEXT = readFileSync(
	join(import.meta.dir, "../components/playground/ingredients.yaml"),
	"utf-8",
);

const LANGS = ["en", "fr"] as const;
type Lang = (typeof LANGS)[number];

/** Opens a homepage Playground link as the Playground would, and compiles it. */
async function loadDemo(url: string) {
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
function runSheetOf(result: RenderableCompilationResult, lang: Lang) {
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
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/** A step of a preview, as the `text` format of the recipe view writes it. */
function stepAsText(action: string, text: PreviewSegment[]): string {
	const withQty = (name: string, ...details: (string | undefined)[]) =>
		[name, ...details.filter(Boolean).map((d) => `(${d})`)].join(" ");
	const body = text
		.map((part) =>
			typeof part === "string"
				? part
				: "ingredient" in part
					? withQty(part.ingredient, part.qty, part.prep)
					: "ref" in part
						? withQty(part.ref, part.qty)
						: "yields" in part
							? `→ ${part.yields}`
							: part.value,
		)
		.join("");
	return `[${action}] ${body}`.replace(/\s+/g, " ").trim();
}

/** The steps of each section of the `text` format, in order. */
function stepsBySection(text: string): string[][] {
	const sections: string[][] = [];
	for (const line of text.split("\n")) {
		if (line.startsWith("─── ")) sections.push([]);
		const step = /^\s+\d+\. (\[.+)$/.exec(line);
		if (step?.[1] && sections.length > 0) {
			sections.at(-1)?.push(step[1].replace(/\s+/g, " ").trim());
		}
	}
	return sections;
}

describe("homepage Playground URLs", () => {
	for (const lang of LANGS) {
		it(`generates valid, compilable Playground links for ${lang}`, async () => {
			const urls = buildHomepagePlaygroundUrls(lang, homepageCopy[lang]);
			const expectedPrefix = lang === "fr" ? "/fr/play#demo=" : "/play#demo=";

			for (const [key, url] of Object.entries(urls)) {
				expect(url.startsWith(expectedPrefix)).toBe(true);
				const { state, result } = await loadDemo(url);

				// Every homepage recipe opens with a real title, and none warns
				// (no unknown ingredient, no deprecated key).
				expect(typeof result.meta?.title).toBe("string");
				expect(String(result.meta?.title).trim().length).toBeGreaterThan(0);
				expect(result.warnings).toEqual([]);

				if (key === "modules") {
					expect(state.files.size).toBe(3);
					expect(result.modules?.[0]?.scaleFactor).toBe(0.5);
				}
				if (key === "schedule") {
					expect(state.outputId).toBe(TIMED_VIEW_ID);
				}
			}
		});

		it(`shows each file name once on the ${lang} page`, () => {
			const copy = homepageCopy[lang];
			const names = [
				copy.recipeFileName,
				copy.modulesFileName,
				copy.scheduleFileName,
				copy.scaleFileName,
				copy.nutritionFileName,
			];
			expect(new Set(names).size).toBe(names.length);
		});
	}
});

describe("homepage examples match the real output", () => {
	for (const lang of LANGS) {
		const copy = homepageCopy[lang];
		const preview = homepagePreviews[lang];
		const urls = buildHomepagePlaygroundUrls(lang, copy);

		it(`modules panel (${lang})`, async () => {
			const { result } = await loadDemo(urls.modules);
			const messages = matchExcerpt(copy.modulesOutput, asJson(result));
			expect(messages.map((m) => m.message)).toEqual([]);

			const sections = result.sections ?? [];
			expect(preview.modules.sections.map((s) => s.title)).toEqual(
				sections.map((s) => s.title),
			);
			preview.modules.sections.forEach((shown, i) => {
				const module = sections[i]?.module;
				const scale = result.modules?.find(
					(m) => m.binding === module?.binding,
				)?.scaleFactor;
				expect(shown.file).toBe(module?.uri.replace(/^\//, ""));
				expect(shown.scale).toBe(scale === 1 ? undefined : scale);
			});
			expect(
				preview.modules.sections.map((s) =>
					s.steps.map((step) => stepAsText(step.action, step.text)),
				),
			).toEqual(stepsBySection(toText(result, { lang })));
		});

		it(`schedule panel (${lang})`, async () => {
			const { result } = await loadDemo(urls.schedule);
			const sheet = runSheetOf(result, lang);
			const messages = matchExcerpt(copy.scheduleOutput, asJson(sheet));
			expect(messages.map((m) => m.message)).toEqual([]);

			const model = describeRunSheet(sheet, result, { lang });
			expect(preview.schedule).toEqual({
				title: sheet.recipes[0]?.title ?? "",
				subtitle: model.subtitle ?? "",
				summary: model.summary ?? "",
				rows: model.schedule,
			});
		});

		it(`scale panel (${lang})`, async () => {
			const { result } = await loadDemo(urls.scale);
			const messages = matchExcerpt(copy.scaleOutput, asJson(result));
			expect(messages.map((m) => m.message)).toEqual([]);

			const items = result.shopping_list;
			expect(
				preview.scale.rows.map((row) => ({
					name: row.name.toLowerCase(),
					bakersPercentage: row.bakersPercentage,
					estimate: row.estimate ?? false,
					reference: row.reference ?? false,
				})),
			).toEqual(
				items.map((item) => ({
					name: String(item.name).toLowerCase(),
					bakersPercentage: item.bakersPercentage,
					estimate: item.isEstimate,
					reference: item.modifiers?.includes("bakers_percentage") ?? false,
				})),
			);
			preview.scale.rows.forEach((row, i) => {
				const item = items[i];
				// "2 sprigs" for 2 `sprig`: the cook's plural, the real number and unit.
				expect(row.qty).toStartWith(
					`${formatNumber(Number(item?.qty), lang)} ${item?.unit}`,
				);
				if (row.ratio) {
					const [count, per] = row.ratio.split(" / ");
					expect(copy.scaleInput).toContain(
						`{${count} ${item?.unit} / ${per?.replace(" ", "")} `,
					);
				}
			});
		});

		it(`nutrition panel (${lang})`, async () => {
			const { result } = await loadDemo(urls.nutrition);
			const messages = matchExcerpt(copy.nutritionOutput, asJson(result));
			expect(messages.map((m) => m.message)).toEqual([]);

			expect(preview.nutrition.ingredients).toEqual(
				result.shopping_list.map((item) => ({
					name: String(item.name).toLowerCase(),
					written: `${formatNumber(Number(item.qty), lang)} ${item.unit}`,
					mass: Math.round(Number(item.normalizedMass) * 10) / 10,
				})),
			);
			const nutrition = result.metrics?.nutrition;
			expect(preview.nutrition.per100g).toEqual(nutrition?.per100g);
			expect(preview.nutrition.perPortion).toEqual(nutrition?.perPortion);
		});
	}
});
