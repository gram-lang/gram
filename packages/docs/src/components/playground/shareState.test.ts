import { describe, expect, it } from "bun:test";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { IngredientData } from "@gram-lang/analyzer";
import { INITIAL_OUTPUT_ID, TIMED_VIEW_ID } from "./outputs";
import { defaultOptions } from "./settingsStorage";
import {
	SHARE_DEFAULT_FILE,
	applyDatabasePatch,
	applyDatabasePatchToYaml,
	buildExampleShareHash,
	buildSharePayload,
	compressPayload,
	computeDatabasePatch,
	createShortShare,
	decodeShareHash,
	decompressPayload,
	encodeShareHash,
	fetchDemoShare,
	fetchShortShare,
	fromBase64Url,
	parseSharePayload,
	toBase64Url,
} from "./shareState";
import { parseDatabaseYaml } from "./database";

const BASE_DB: Record<string, IngredientData> = {
	flour: {
		name: "Flour",
		physical: { density: 0.6 },
		nutrition: { calories: 364, carbs: 76, protein: 10, fat: 1 },
	},
	salt: {
		name: "Salt",
		physical: { density: 1.2 },
		nutrition: { calories: 0, carbs: 0, protein: 0, fat: 0 },
	},
	butter: {
		name: "Butter",
		physical: { density: 0.91 },
		nutrition: { calories: 717, carbs: 0.1, protein: 0.9, fat: 81 },
	},
};

describe("shareState", () => {
	it("round-trips a minimal single-file recipe and omits default fields", async () => {
		const files = new Map([
			[SHARE_DEFAULT_FILE, "Mix @flour{500g} and @water{350g}."],
		]);
		const payload = buildSharePayload({
			files,
			entryFile: SHARE_DEFAULT_FILE,
			activeFile: SHARE_DEFAULT_FILE,
			outputId: INITIAL_OUTPUT_ID,
			format: "html",
			scale: {
				factorString: "100",
				targetId: null,
				targetQty: null,
				targetUnit: "",
			},
			stockedUris: new Set(),
			options: defaultOptions(),
			databaseDirty: false,
		});

		expect(payload).toEqual({ c: "Mix @flour{500g} and @water{350g}." });

		const hash = await encodeShareHash({
			files,
			entryFile: SHARE_DEFAULT_FILE,
			activeFile: SHARE_DEFAULT_FILE,
		});
		expect(hash.startsWith("#v1=")).toBe(true);

		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind !== "v1") return;
		expect([...decoded.state.files.entries()]).toEqual([
			[SHARE_DEFAULT_FILE, "Mix @flour{500g} and @water{350g}."],
		]);
		expect(decoded.state.entryFile).toBe(SHARE_DEFAULT_FILE);
		expect(decoded.state.activeFile).toBe(SHARE_DEFAULT_FILE);
		expect(decoded.state.outputId).toBe(INITIAL_OUTPUT_ID);
		expect(decoded.state.format).toBe("html");
		expect(decoded.state.database).toEqual({ kind: "default" });
		expect(decoded.state.plan).toBeNull();
	});

	it("preserves custom filename for single-file recipes", async () => {
		const files = new Map([
			["/lemon-curd.gram", "Whisk @eggs{3} and @sugar{120g}."],
		]);
		const hash = await encodeShareHash({
			files,
			entryFile: "/lemon-curd.gram",
			activeFile: "/lemon-curd.gram",
		});
		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind !== "v1") return;
		expect(decoded.state.entryFile).toBe("/lemon-curd.gram");
		expect(decoded.state.activeFile).toBe("/lemon-curd.gram");
		expect(decoded.state.files.get("/lemon-curd.gram")).toBe(
			"Whisk @eggs{3} and @sugar{120g}.",
		);
	});

	it("round-trips multi-file recipes with @use, entryFile, activeFile, and stock", async () => {
		const files = new Map([
			[
				"/lemon-tart.gram",
				"@use ./bases/shortcrust.gram as &crust\n\nFill &crust.",
			],
			["/bases/shortcrust.gram", "Mix @flour{250g} and @butter{125g}."],
		]);
		const hash = await encodeShareHash({
			files,
			entryFile: "/lemon-tart.gram",
			activeFile: "/bases/shortcrust.gram",
			stockedUris: new Set(["/bases/shortcrust.gram"]),
		});

		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind !== "v1") return;
		expect([...decoded.state.files.entries()]).toEqual([...files.entries()]);
		expect(decoded.state.entryFile).toBe("/lemon-tart.gram");
		expect(decoded.state.activeFile).toBe("/bases/shortcrust.gram");
		expect(decoded.state.stockedUris).toEqual(["/bases/shortcrust.gram"]);
	});

	it("round-trips scaling by percentage and by target ingredient", async () => {
		const files = new Map([[SHARE_DEFAULT_FILE, "Knead @flour{500g}."]]);

		const factorHash = await encodeShareHash({
			files,
			entryFile: SHARE_DEFAULT_FILE,
			activeFile: SHARE_DEFAULT_FILE,
			scale: {
				factorString: "200",
				targetId: null,
				targetQty: null,
				targetUnit: "",
			},
		});
		const decodedFactor = await decodeShareHash(factorHash);
		expect(decodedFactor.kind).toBe("v1");
		if (decodedFactor.kind === "v1") {
			expect(decodedFactor.state.scale).toEqual({
				factorString: "200",
				targetId: null,
				targetQty: null,
				targetUnit: "",
			});
		}

		const targetHash = await encodeShareHash({
			files,
			entryFile: SHARE_DEFAULT_FILE,
			activeFile: SHARE_DEFAULT_FILE,
			scale: {
				factorString: "150",
				targetId: "flour",
				targetQty: 750,
				targetUnit: "g",
			},
		});
		const decodedTarget = await decodeShareHash(targetHash);
		expect(decodedTarget.kind).toBe("v1");
		if (decodedTarget.kind === "v1") {
			expect(decodedTarget.state.scale).toEqual({
				factorString: "100",
				targetId: "flour",
				targetQty: 750,
				targetUnit: "g",
			});
		}
	});

	it("round-trips view, format, plan settings, and partial renderer options", async () => {
		const files = new Map([[SHARE_DEFAULT_FILE, "Rest @dough{1} ~_{12h}."]]);
		const hash = await encodeShareHash(
			{
				files,
				entryFile: SHARE_DEFAULT_FILE,
				activeFile: SHARE_DEFAULT_FILE,
				outputId: TIMED_VIEW_ID,
				format: "markdown",
				schedule: "upfront",
				rests: "longest",
				options: {
					...defaultOptions(),
					bakersMathOnly: true,
					bakersReference: "flour",
					comments: "hide",
					temperatureUnit: "fahrenheit",
					nutritionEstimation: false,
				},
				plan: {
					serveAt: "2026-12-20T13:00",
					timeZone: "Europe/Paris",
					from: "09:00",
					to: "21:00",
					customWeekdays: true,
					weekdays: {
						sat: { enabled: true, from: "10:00", to: "20:00" },
						sun: { enabled: false, from: "09:00", to: "21:00" },
					},
				},
			},
			{ localTimeZone: "UTC" },
		);

		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind !== "v1") return;
		expect(decoded.state.outputId).toBe(TIMED_VIEW_ID);
		expect(decoded.state.format).toBe("markdown");
		expect(decoded.state.schedule).toBe("upfront");
		expect(decoded.state.rests).toBe("longest");
		expect(decoded.state.options.bakersMathOnly).toBe(true);
		expect(decoded.state.options.bakersReference).toBe("flour");
		expect(decoded.state.options.comments).toBe("hide");
		expect(decoded.state.options.temperatureUnit).toBe("fahrenheit");
		expect(decoded.state.options.nutritionEstimation).toBe(false);
		expect(decoded.state.plan).toEqual({
			serveAt: "2026-12-20T13:00",
			timeZone: "Europe/Paris",
			from: "09:00",
			to: "21:00",
			customWeekdays: true,
			weekdays: {
				sat: { enabled: true, from: "10:00", to: "20:00" },
				sun: { enabled: false, from: "09:00", to: "21:00" },
			},
		});
	});

	it("encodes a valid database edit as a compact delta patch (dbp) and restores it", async () => {
		const modifiedDb: Record<string, IngredientData> = {
			...BASE_DB,
			"matcha-powder": {
				name: "Matcha",
				physical: { density: 0.45 },
			},
		};
		delete modifiedDb.salt;

		const bigYaml = `# header comment\n${"x: 1\n".repeat(100)}`;
		const payload = buildSharePayload(
			{
				files: new Map([[SHARE_DEFAULT_FILE, "Whisk @matcha-powder{2 tsp}."]]),
				entryFile: SHARE_DEFAULT_FILE,
				activeFile: SHARE_DEFAULT_FILE,
				databaseDirty: true,
				database: modifiedDb,
				databaseSource: bigYaml,
				databaseError: null,
			},
			{ baseDatabase: BASE_DB },
		);

		expect(payload.db).toBeUndefined();
		expect(payload.dbp).toEqual({
			s: {
				"matcha-powder": {
					name: "Matcha",
					physical: { density: 0.45 },
				},
			},
			d: ["salt"],
		});

		const hash = await encodeShareHash(
			{
				files: new Map([[SHARE_DEFAULT_FILE, "Whisk @matcha-powder{2 tsp}."]]),
				entryFile: SHARE_DEFAULT_FILE,
				activeFile: SHARE_DEFAULT_FILE,
				databaseDirty: true,
				database: modifiedDb,
				databaseSource: bigYaml,
				databaseError: null,
			},
			{ baseDatabase: BASE_DB },
		);
		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind !== "v1") return;
		expect(decoded.state.database.kind).toBe("patch");
		if (decoded.state.database.kind !== "patch") return;
		const restored = applyDatabasePatch(BASE_DB, decoded.state.database.patch);
		expect(restored).toEqual(modifiedDb);
	});

	it("encodes raw YAML (db) when smaller than a patch or when YAML has a syntax error", async () => {
		const smallYaml = "yuzu:\n  physical:\n    density: 1.02\n";
		const smallPayload = buildSharePayload(
			{
				files: new Map([[SHARE_DEFAULT_FILE, "Squeeze @yuzu{20 ml}."]]),
				entryFile: SHARE_DEFAULT_FILE,
				activeFile: SHARE_DEFAULT_FILE,
				databaseDirty: true,
				database: { yuzu: { physical: { density: 1.02 } } },
				databaseSource: smallYaml,
				databaseError: null,
			},
			{ baseDatabase: BASE_DB },
		);
		expect(smallPayload.db).toBe(smallYaml);
		expect(smallPayload.dbp).toBeUndefined();

		const brokenYaml = "yuzu:\n  physical: [broken";
		const brokenPayload = buildSharePayload(
			{
				files: new Map([[SHARE_DEFAULT_FILE, "Squeeze @yuzu{20 ml}."]]),
				entryFile: SHARE_DEFAULT_FILE,
				activeFile: SHARE_DEFAULT_FILE,
				databaseDirty: true,
				database: BASE_DB,
				databaseSource: brokenYaml,
				databaseError: "YAML syntax error",
			},
			{ baseDatabase: BASE_DB },
		);
		expect(brokenPayload.db).toBe(brokenYaml);
		expect(brokenPayload.dbp).toBeUndefined();

		const hash = await encodeShareHash(
			{
				files: new Map([[SHARE_DEFAULT_FILE, "Squeeze @yuzu{20 ml}."]]),
				entryFile: SHARE_DEFAULT_FILE,
				activeFile: SHARE_DEFAULT_FILE,
				databaseDirty: true,
				databaseSource: smallYaml,
			},
			{ baseDatabase: BASE_DB },
		);
		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind === "v1") {
			expect(decoded.state.database).toEqual({
				kind: "raw",
				source: smallYaml,
			});
		}
	});

	it("reconstructs YAML text from a delta patch while preserving comments", async () => {
		const baseYaml = [
			"# Shared ingredients",
			"flour:",
			"  name: Flour",
			"  physical:",
			"    density: 0.6",
			"",
			"salt:",
			"  name: Salt",
			"  physical:",
			"    density: 1.2",
			"",
		].join("\n");

		const patch = computeDatabasePatch(
			{
				flour: { name: "Flour", physical: { density: 0.65 } },
				matcha: { name: "Matcha", physical: { density: 0.45 } },
			},
			{
				flour: { name: "Flour", physical: { density: 0.6 } },
				salt: { name: "Salt", physical: { density: 1.2 } },
			},
		);
		expect(patch).not.toBeNull();
		const updatedYaml = await applyDatabasePatchToYaml(baseYaml, patch!);
		expect(updatedYaml).toContain("# Shared ingredients");
		expect(updatedYaml).not.toContain("salt:");

		const reparsed = await parseDatabaseYaml(updatedYaml, "expected object");
		expect(reparsed.ok).toBe(true);
		if (reparsed.ok) {
			expect(reparsed.database.flour?.physical?.density).toBe(0.65);
			expect(reparsed.database.matcha?.physical?.density).toBe(0.45);
			expect(reparsed.database.salt).toBeUndefined();
		}
	});

	it("parses #example= hashes with optional &view=", async () => {
		expect(await decodeShareHash("#example=pizza.gram")).toEqual({
			kind: "example",
			id: "pizza.gram",
		});
		expect(
			await decodeShareHash(`#example=lemon-tart&view=${TIMED_VIEW_ID}`),
		).toEqual({
			kind: "example",
			id: "lemon-tart",
			view: TIMED_VIEW_ID,
		});
		expect(
			await decodeShareHash("#example=pizza.gram&view=nonexistent"),
		).toEqual({
			kind: "example",
			id: "pizza.gram",
		});
	});

	it("handles empty and invalid hashes gracefully", async () => {
		expect(await decodeShareHash("")).toEqual({ kind: "none" });
		expect(await decodeShareHash("#")).toEqual({ kind: "none" });
		expect(await decodeShareHash("#v1=not-valid-deflate-!!!")).toEqual({
			kind: "invalid",
		});
		expect(await decodeShareHash("#v1=")).toEqual({ kind: "invalid" });
		expect(await decodeShareHash("#example=")).toEqual({ kind: "invalid" });
		expect(await decodeShareHash("#unknown=123")).toEqual({ kind: "invalid" });
		expect(parseSharePayload({})).toBeNull();
		expect(parseSharePayload({ fs: {} })).toBeNull();
		expect(fromBase64Url("bad!char")).toBeNull();
	});

	it("is byte-compatible with node:zlib deflateRawSync / inflateRawSync", async () => {
		const sample = JSON.stringify({
			c: "Crème au @citron{2} et @sucre{100g} : 180°C",
			out: TIMED_VIEW_ID,
		});
		// Web CompressionStream -> Node inflateRawSync
		const webEncoded = await compressPayload(sample);
		const webBytes = fromBase64Url(webEncoded);
		expect(webBytes).not.toBeNull();
		expect(inflateRawSync(webBytes!).toString("utf-8")).toBe(sample);

		// Node deflateRawSync -> Web DecompressionStream
		const nodeEncoded = toBase64Url(
			deflateRawSync(Buffer.from(sample, "utf-8")),
		);
		expect(await decompressPayload(nodeEncoded)).toBe(sample);
	});

	it("parses #s= short share hashes and validates IDs", async () => {
		expect(await decodeShareHash("#s=a8f3k29xQm")).toEqual({
			kind: "short",
			id: "a8f3k29xQm",
		});
		expect(await decodeShareHash("#s=short")).toEqual({ kind: "invalid" });
		expect(await decodeShareHash("#s=bad!id1234")).toEqual({
			kind: "invalid",
		});
	});

	it("produces #example= hashes for unmodified presets and null when edited", () => {
		const loaded = new Map([["/pizza.gram", "Knead @flour{500g}."]]);
		expect(
			buildExampleShareHash(
				"pizza.gram",
				{
					files: new Map(loaded),
					entryFile: "/pizza.gram",
					activeFile: "/pizza.gram",
					outputId: INITIAL_OUTPUT_ID,
				},
				loaded,
			),
		).toBe("#example=pizza.gram");

		expect(
			buildExampleShareHash(
				"pizza.gram",
				{
					files: new Map(loaded),
					entryFile: "/pizza.gram",
					activeFile: "/pizza.gram",
					outputId: TIMED_VIEW_ID,
				},
				loaded,
			),
		).toBe(`#example=pizza.gram&view=${TIMED_VIEW_ID}`);

		// Edited file -> must fall back to full share state
		expect(
			buildExampleShareHash(
				"pizza.gram",
				{
					files: new Map([["/pizza.gram", "Knead @flour{600g}."]]),
					entryFile: "/pizza.gram",
					activeFile: "/pizza.gram",
					outputId: INITIAL_OUTPUT_ID,
				},
				loaded,
			),
		).toBeNull();

		// Modified scale -> must fall back to full share state
		expect(
			buildExampleShareHash(
				"pizza.gram",
				{
					files: new Map(loaded),
					entryFile: "/pizza.gram",
					activeFile: "/pizza.gram",
					scale: {
						factorString: "200",
						targetId: null,
						targetQty: null,
						targetUnit: "",
					},
				},
				loaded,
			),
		).toBeNull();
	});

	it("creates and fetches short shares via /api/share and falls back on error", async () => {
		const encoded = (
			await encodeShareHash({
				files: new Map([[SHARE_DEFAULT_FILE, "Whisk @eggs{3}."]]),
				entryFile: SHARE_DEFAULT_FILE,
				activeFile: SHARE_DEFAULT_FILE,
			})
		).slice("#v1=".length);

		const mockOkFetch = (async (
			input: RequestInfo | URL,
			init?: RequestInit,
		) => {
			const url = String(input);
			if (init?.method === "POST" && url === "/api/share") {
				return new Response(JSON.stringify({ id: "a8f3k29xQm" }), {
					status: 201,
					headers: { "Content-Type": "application/json" },
				});
			}
			if (url === "/api/share/a8f3k29xQm") {
				return new Response(JSON.stringify({ payload: encoded }), {
					status: 200,
					headers: { "Content-Type": "application/json" },
				});
			}
			return new Response("Not found", { status: 404 });
		}) as typeof fetch;

		const id = await createShortShare(encoded, { fetchImpl: mockOkFetch });
		expect(id).toBe("a8f3k29xQm");

		const restored = await fetchShortShare(id!, { fetchImpl: mockOkFetch });
		expect(restored?.files.get(SHARE_DEFAULT_FILE)).toBe("Whisk @eggs{3}.");

		const failingFetch = (async () => {
			throw new Error("network down");
		}) as unknown as typeof fetch;
		expect(
			await createShortShare(encoded, { fetchImpl: failingFetch }),
		).toBeNull();
		expect(
			await fetchShortShare("a8f3k29xQm", { fetchImpl: failingFetch }),
		).toBeNull();
	});

	it("parses #demo= hashes and loads static demo JSON payloads", async () => {
		expect(await decodeShareHash("#demo=country-loaf")).toEqual({
			kind: "demo",
			id: "country-loaf",
		});
		expect(await decodeShareHash("#demo=Bad_ID!")).toEqual({
			kind: "invalid",
		});

		const mockFetch = (async (input: RequestInfo | URL) => {
			if (String(input) === "/examples/demos/country-loaf.json") {
				return new Response(
					JSON.stringify({
						c: "---\ntitle: Country Loaf\n---\n\n[Mix] @flour{500g}.",
						f: "/country-loaf.gram",
					}),
					{ status: 200, headers: { "Content-Type": "application/json" } },
				);
			}
			return new Response("Not found", { status: 404 });
		}) as typeof fetch;

		const state = await fetchDemoShare("country-loaf", {
			fetchImpl: mockFetch,
		});
		expect(state?.entryFile).toBe("/country-loaf.gram");
		expect(state?.files.get("/country-loaf.gram")).toContain("Country Loaf");
		expect(
			await fetchDemoShare("missing-demo", { fetchImpl: mockFetch }),
		).toBeNull();
	});
});
