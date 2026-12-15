import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WarningCode } from "@gram-lang/kitchen";
import { ModuleWarningCode } from "@gram-lang/modules";

/*
 * Every warning code of the shared vocabulary (kitchen's `WarningCode`, the
 * modules' `ModuleWarningCode`) must show up in at least one golden of the
 * corpus, so a port reproducing the corpus reproduces every warning path. The
 * pipeline suite carries them in `warnings` (compiled.json, analyzed.json),
 * the scheduler suite in `diagnostics` (schedule.json, projected.json): a
 * scheduler diagnostic shares its code with the warning kitchen turns it into.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOTS = [join(HERE, "cases"), join(HERE, "schedule", "cases")];

/**
 * Codes no static case can reach, each with the reason. An entry that a golden
 * starts to cover, or that leaves the vocabulary, fails the test: drop it.
 */
const EXCLUDED: Record<string, string> = {
	// Needs a chain of more than 32 nested `@use` (`DEFAULT_MAX_DEPTH`), i.e.
	// 33 module files in one case directory: a golden that size documents
	// nothing a reader can check. Covered by packages/modules/tests/graph.test.ts.
	[ModuleWarningCode.MODULE_DEPTH_EXCEEDED]: "33 nested modules",
};

function goldenFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return goldenFiles(path);
		return name.endsWith(".json") ? [path] : [];
	});
}

/** The `code` of every entry of a `warnings` or `diagnostics` array, at any depth. */
function collectCodes(value: unknown, into: Set<string>): void {
	if (Array.isArray(value)) {
		for (const item of value) collectCodes(item, into);
		return;
	}
	if (value === null || typeof value !== "object") return;
	for (const [key, child] of Object.entries(value)) {
		if ((key === "warnings" || key === "diagnostics") && Array.isArray(child)) {
			for (const entry of child) {
				const code = (entry as { code?: unknown } | null)?.code;
				if (typeof code === "string") into.add(code);
			}
		}
		collectCodes(child, into);
	}
}

const covered = new Set<string>();
for (const root of ROOTS) {
	for (const file of goldenFiles(root)) {
		collectCodes(JSON.parse(readFileSync(file, "utf8")), covered);
	}
}

const vocabulary = [
	...new Set([
		...Object.values(WarningCode),
		...Object.values(ModuleWarningCode),
	]),
].sort();

describe("conformance coverage of warning codes", () => {
	it("finds the codes in the goldens (sanity check of the walk)", () => {
		expect(covered.size).toBeGreaterThan(10);
	});

	it("has every warning code in at least one golden, or excluded with a reason", () => {
		const missing = vocabulary.filter(
			(code) => !covered.has(code) && !(code in EXCLUDED),
		);
		expect(missing).toEqual([]);
	});

	it("keeps the exclusion list exact", () => {
		const stale = Object.keys(EXCLUDED).filter(
			(code) => covered.has(code) || !vocabulary.includes(code),
		);
		expect(stale).toEqual([]);
	});
});

/*
 * Every property the published schema of a golden declares must show up in at
 * least one golden of that kind (`compiled.json` for the compiled schema,
 * `analyzed.json` for the analyzed one), so a port reproducing the corpus
 * meets every field it may have to write.
 */

/** Keys a schema declares that no golden of its kind can carry, each with the reason. */
const EXCLUDED_KEYS: Record<"compiled" | "analyzed", Record<string, string>> = {
	compiled: {
		// `Usage` fields filled by analyze(), deprecated on kitchen's types
		// (api-analyzed-fields-on-kitchen-types): analyzed.json carries them.
		bakersPercentage: "set by the analyzer",
		conversionMethod: "set by the analyzer",
		isEstimate: "set by the analyzer",
		normalizedMass: "set by the analyzer",
		purchasingMass: "set by the analyzer",
	},
	analyzed: {},
};
/** Keys neither kind can carry: the schemas share the types that declare them. */
const UNREACHABLE: Record<string, string> = {
	// Dropped from every golden by run.ts (`withoutGenerator`): it names a version.
	generator: "not written to goldens",
	// Only the "upfront" and "per day" layouts defer a preparation; kitchen lays
	// `schedule` out in the default "per section" one. schedule/cases covers it.
	deferred: "default layout never defers",
	// AST fields that `PendingRatio` and `RelativeQuantityAST` inherit: kitchen
	// builds the pending node from a fixed list (`pendingRatio`), writes the
	// shown name into `target` and drops a quantity whose number was refused
	// (a mention's own `invalidNumber`, since 1.8.0, is covered by warn-037).
	durationRaw: "AST only",
	targetDisplayName: "AST only",
};

function schemaKeys(file: string): Set<string> {
	const keys = new Set<string>();
	const walk = (value: unknown): void => {
		if (Array.isArray(value)) {
			for (const item of value) walk(item);
			return;
		}
		if (value === null || typeof value !== "object") return;
		const { properties } = value as { properties?: object };
		if (properties) for (const key of Object.keys(properties)) keys.add(key);
		for (const child of Object.values(value)) walk(child);
	};
	walk(JSON.parse(readFileSync(join(HERE, "schema", file), "utf8")));
	return keys;
}

function goldenKeys(name: string): Set<string> {
	const keys = new Set<string>();
	const walk = (value: unknown): void => {
		if (Array.isArray(value)) {
			for (const item of value) walk(item);
			return;
		}
		if (value === null || typeof value !== "object") return;
		for (const [key, child] of Object.entries(value)) {
			keys.add(key);
			walk(child);
		}
	};
	for (const file of goldenFiles(join(HERE, "cases"))) {
		if (file.endsWith(`/${name}`)) walk(JSON.parse(readFileSync(file, "utf8")));
	}
	return keys;
}

describe("conformance coverage of schema keys", () => {
	for (const kind of ["compiled", "analyzed"] as const) {
		const declared = schemaKeys(`${kind}.schema.json`);
		const seen = goldenKeys(`${kind}.json`);
		const excluded = { ...UNREACHABLE, ...EXCLUDED_KEYS[kind] };

		it(`has every key of ${kind}.schema.json in a ${kind}.json golden, or excluded with a reason`, () => {
			const missing = [...declared]
				.filter((key) => !seen.has(key) && !(key in excluded))
				.sort();
			expect(missing).toEqual([]);
		});

		it(`keeps the ${kind} exclusion list exact`, () => {
			const stale = Object.keys(excluded)
				.filter((key) => seen.has(key) || !declared.has(key))
				.sort();
			expect(stale).toEqual([]);
		});
	}
});
