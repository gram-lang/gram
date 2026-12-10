import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadModuleGraph } from "@gram-lang/modules";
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
import { buildHomepagePlaygroundUrls } from "./homepage-playground";
import { getPlaygroundDemoRegistry } from "./playground-url";

const DEFAULT_DB_TEXT = readFileSync(
	join(import.meta.dir, "../components/playground/ingredients.yaml"),
	"utf-8",
);

describe("homepage Playground URLs", () => {
	for (const lang of ["en", "fr"] as const) {
		it(`generates valid, compilable Playground links for ${lang}`, async () => {
			const defaultDbParsed = await parseDatabaseYaml(
				DEFAULT_DB_TEXT,
				"expected object",
			);
			expect(defaultDbParsed.ok).toBe(true);
			if (!defaultDbParsed.ok) return;

			const urls = buildHomepagePlaygroundUrls(lang, homepageCopy[lang]);
			const expectedPrefix = lang === "fr" ? "/fr/play#demo=" : "/play#demo=";
			const registry = getPlaygroundDemoRegistry();

			for (const [key, url] of Object.entries(urls)) {
				expect(url.startsWith(expectedPrefix)).toBe(true);
				const hash = url.slice(url.indexOf("#"));
				const decoded = await decodeShareHash(hash);
				expect(decoded.kind).toBe("demo");
				if (decoded.kind !== "demo") continue;

				const rawJson = registry.get(decoded.id);
				expect(rawJson).toBeDefined();
				const state = parseSharePayload(JSON.parse(rawJson!));
				expect(state).not.toBeNull();
				if (!state) continue;

				let db = defaultDbParsed.database;
				if (state.database.kind === "raw") {
					const parsed = await parseDatabaseYaml(
						state.database.source,
						"expected object",
					);
					expect(parsed.ok).toBe(true);
					if (parsed.ok) db = parsed.database;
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

				// Every homepage recipe opens with a real title and no deprecation warnings
				expect(typeof out.result.meta?.title).toBe("string");
				expect(String(out.result.meta?.title).trim().length).toBeGreaterThan(0);
				expect(
					out.result.warnings.some(
						(w) => w.code === "DEPRECATED_FRONTMATTER_KEY",
					),
				).toBe(false);

				if (key === "hero") {
					expect(out.result.warnings).toEqual([]);
				}
				if (key === "modules") {
					expect(state.files.size).toBe(3);
					expect(out.result.modules?.[0]?.scaleFactor).toBe(0.5);
					expect(out.result.warnings).toEqual([]);
				}
				if (key === "schedule") {
					expect(state.outputId).toBe(TIMED_VIEW_ID);
					expect(out.result.warnings).toEqual([]);
				}
				if (key === "scale") {
					expect(
						out.result.shopping_list.some((i) => i.bakersPercentage === 100),
					).toBe(true);
					expect(out.result.warnings).toEqual([]);
				}
				if (key === "nutrition") {
					expect(
						out.result.metrics?.nutrition?.perPortion?.calories,
					).toBeGreaterThan(200);
					expect(out.result.warnings).toEqual([]);
				}
			}
		});
	}
});
