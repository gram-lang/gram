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
