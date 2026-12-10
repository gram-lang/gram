import { describe, expect, it } from "bun:test";
import type { OutputId } from "@gram-lang/renderer";
import {
	INITIAL_OUTPUT_ID,
	TIMED_VIEW_ID,
} from "../components/playground/outputs";
import {
	SHARE_DEFAULT_FILE,
	decodeShareHash,
} from "../components/playground/shareState";
import {
	buildPlaygroundHash,
	buildPlaygroundUrl,
	ensureFrontmatterTitle,
	getPlaygroundDemoRegistry,
} from "./playground-url";

describe("playground-url (build-time URL builder)", () => {
	it("builds EN and FR single-file URLs that decode identically via Web DecompressionStream", async () => {
		const recipe =
			"## Lemon Curd\n\n[Mix] Whisk @eggs{3} and @sugar{120g} to ^{82°C}.";

		const enUrl = buildPlaygroundUrl({
			code: `\n${recipe}\n`,
			filename: "lemon-curd.gram",
			lang: "en",
		});
		expect(enUrl.startsWith("/play#v1=")).toBe(true);

		const frUrl = buildPlaygroundUrl({
			code: recipe,
			filename: "cremeux-citron.gram",
			lang: "fr",
		});
		expect(frUrl.startsWith("/fr/play#v1=")).toBe(true);

		const decoded = await decodeShareHash(enUrl.slice("/play".length));
		expect(decoded.kind).toBe("v1");
		if (decoded.kind !== "v1") return;
		expect(decoded.state.entryFile).toBe("/lemon-curd.gram");
		expect(decoded.state.activeFile).toBe("/lemon-curd.gram");
		expect(decoded.state.files.get("/lemon-curd.gram")).toBe(recipe);
		expect(decoded.state.outputId).toBe(INITIAL_OUTPUT_ID);
		expect(decoded.state.database).toEqual({ kind: "default" });
	});

	it("builds multi-file URLs with entry, active, and stocked files", async () => {
		const url = buildPlaygroundUrl({
			files: {
				"lemon-tart.gram":
					'@use "./bases/shortcrust.gram" as &crust\n\n[Bake] Bake &crust{250g}.',
				"bases/shortcrust.gram":
					"## Shortcrust\n\n[Mix] Rub @flour{250g} and @butter{125g}.",
			},
			entry: "lemon-tart.gram",
			active: "bases/shortcrust.gram",
			stocked: ["bases/shortcrust.gram"],
		});

		const decoded = await decodeShareHash(url.slice("/play".length));
		expect(decoded.kind).toBe("v1");
		if (decoded.kind !== "v1") return;
		expect(decoded.state.entryFile).toBe("/lemon-tart.gram");
		expect(decoded.state.activeFile).toBe("/bases/shortcrust.gram");
		expect(decoded.state.stockedUris).toEqual(["/bases/shortcrust.gram"]);
		expect(decoded.state.files.size).toBe(2);
		expect(decoded.state.files.get("/bases/shortcrust.gram")).toContain(
			"@flour{250g}",
		);
	});

	it("preserves view, format, scale, plan, options, schedule, and rests", async () => {
		const hash = buildPlaygroundHash({
			code: "## Dough\n\n[Rest] Rest @dough{500g} for ~_{8-24h}.",
			view: TIMED_VIEW_ID as OutputId,
			format: "markdown",
			scale: { id: "dough", qty: 1000, unit: "g" },
			plan: {
				serveAt: "2026-11-21T20:00",
				timeZone: "Europe/Paris",
			},
			options: {
				bakersMathOnly: true,
				bakersReference: "dough",
				temperatureUnit: "celsius",
			},
			schedule: "upfront",
			rests: "longest",
		});

		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind !== "v1") return;
		expect(decoded.state.outputId).toBe(TIMED_VIEW_ID);
		expect(decoded.state.format).toBe("markdown");
		expect(decoded.state.scale).toEqual({
			factorString: "100",
			targetId: "dough",
			targetQty: 1000,
			targetUnit: "g",
		});
		expect(decoded.state.plan).toEqual({
			serveAt: "2026-11-21T20:00",
			timeZone: "Europe/Paris",
			from: "08:00",
			to: "22:00",
			customWeekdays: false,
		});
		expect(decoded.state.options.bakersMathOnly).toBe(true);
		expect(decoded.state.options.bakersReference).toBe("dough");
		expect(decoded.state.options.temperatureUnit).toBe("celsius");
		expect(decoded.state.schedule).toBe("upfront");
		expect(decoded.state.rests).toBe("longest");
	});

	it("encodes percentage scale shortcuts", async () => {
		const hash = buildPlaygroundHash({
			code: "[Mix] Combine @flour{500g} and @water{350g}.",
			scale: 200,
		});
		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind !== "v1") return;
		expect(decoded.state.scale.factorString).toBe("200");
		expect(decoded.state.scale.targetId).toBeNull();
	});

	it("encodes raw custom database (db) and delta patches (dbPatch)", async () => {
		const rawDb = "heavy-cream:\n  physical:\n    density: 1\n";
		const rawHash = buildPlaygroundHash({
			code: "[Whisk] Whip @heavy cream{1 cup}.",
			db: rawDb,
		});
		const decodedRaw = await decodeShareHash(rawHash);
		expect(decodedRaw.kind).toBe("v1");
		if (decodedRaw.kind === "v1") {
			expect(decodedRaw.state.database).toEqual({
				kind: "raw",
				source: rawDb.trim(),
			});
		}

		const patchHash = buildPlaygroundHash({
			code: "[Whisk] Whip @heavy cream{1 cup}.",
			dbPatch: {
				s: {
					"heavy-cream": {
						name: "Heavy Cream",
						physical: { density: 1 },
					},
				},
			},
		});
		const decodedPatch = await decodeShareHash(patchHash);
		expect(decodedPatch.kind).toBe("v1");
		if (decodedPatch.kind === "v1") {
			expect(decodedPatch.state.database).toEqual({
				kind: "patch",
				patch: {
					s: {
						"heavy-cream": {
							name: "Heavy Cream",
							physical: { density: 1 },
						},
					},
				},
			});
		}
	});

	it("builds #example= preset URLs with optional view", async () => {
		expect(buildPlaygroundUrl({ example: "pizza.gram" })).toBe(
			"/play#example=pizza.gram",
		);
		expect(
			buildPlaygroundUrl({
				example: "lemon-tart",
				view: TIMED_VIEW_ID as OutputId,
				lang: "fr",
			}),
		).toBe(`/fr/play#example=lemon-tart&view=${TIMED_VIEW_ID}`);
		expect(
			buildPlaygroundUrl({
				example: "pizza.gram",
				view: INITIAL_OUTPUT_ID as OutputId,
			}),
		).toBe("/play#example=pizza.gram");

		const decoded = await decodeShareHash(
			buildPlaygroundHash({
				example: "lemon-tart",
				view: TIMED_VIEW_ID as OutputId,
			}),
		);
		expect(decoded).toEqual({
			kind: "example",
			id: "lemon-tart",
			view: TIMED_VIEW_ID,
		});
	});

	it("uses SHARE_DEFAULT_FILE when no filename is given and rejects empty inputs", async () => {
		const hash = buildPlaygroundHash({
			code: "[Mix] Stir @water{100ml}.",
		});
		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind === "v1") {
			expect(decoded.state.entryFile).toBe(SHARE_DEFAULT_FILE);
		}

		expect(() => buildPlaygroundHash({ example: "  " })).toThrow();
		expect(() => buildPlaygroundHash({ files: {} })).toThrow();
	});

	it("injects frontmatter title when missing without overwriting an existing one", async () => {
		expect(
			ensureFrontmatterTitle("## Dough\n\n[Mix] @flour{500g}.", "Country Loaf"),
		).toBe("---\ntitle: Country Loaf\n---\n\n## Dough\n\n[Mix] @flour{500g}.");

		expect(
			ensureFrontmatterTitle(
				"---\nportions: 4\n---\n\n## Chantilly",
				"Chantilly Cream",
			),
		).toBe("---\ntitle: Chantilly Cream\nportions: 4\n---\n\n## Chantilly");

		const alreadyTitled = "---\ntitle: Existing Title\n---\n\n## Step";
		expect(ensureFrontmatterTitle(alreadyTitled, "Ignored Title")).toBe(
			alreadyTitled,
		);

		const hash = buildPlaygroundHash({
			code: "## Bread\n\n[Mix] @flour{500g}.",
			filename: "bread.gram",
			title: "Bread: Classic",
		});
		const decoded = await decodeShareHash(hash);
		expect(decoded.kind).toBe("v1");
		if (decoded.kind === "v1") {
			expect(decoded.state.files.get("/bread.gram")).toContain(
				'title: "Bread: Classic"',
			);
		}
	});

	it("registers static #demo= payloads and rejects conflicting IDs", () => {
		const registry = getPlaygroundDemoRegistry();
		registry.delete("unit-test-demo");

		const url = buildPlaygroundUrl({
			demo: "unit-test-demo",
			code: "[Mix] @flour{500g}.",
			filename: "test.gram",
			title: "Test Bread",
		});
		expect(url).toBe("/play#demo=unit-test-demo");

		const stored = registry.get("unit-test-demo");
		expect(stored).toBeDefined();
		const parsed = JSON.parse(stored!);
		expect(parsed.f).toBe("/test.gram");
		expect(parsed.c).toContain("title: Test Bread");

		// Re-registering the exact same payload is idempotent
		expect(
			buildPlaygroundUrl({
				demo: "unit-test-demo",
				code: "[Mix] @flour{500g}.",
				filename: "test.gram",
				title: "Test Bread",
			}),
		).toBe("/play#demo=unit-test-demo");

		// Registering a different payload under the same ID throws
		expect(() =>
			buildPlaygroundUrl({
				demo: "unit-test-demo",
				code: "[Mix] @flour{600g}.",
				filename: "test.gram",
			}),
		).toThrow();

		registry.delete("unit-test-demo");
	});
});
