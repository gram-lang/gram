import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/*
 * The core packages, whose output this corpus pins, keep to what a port can
 * reproduce exactly (`.notes/backlog/RUST_MIGRATION_PLAN.md`):
 * - no lookaround in a regular expression (`(?=`, `(?!`, `(?<=`, `(?<!`):
 *   Rust's `regex` crate has none, so each would have to be rewritten by hand;
 * - no `localeCompare`: its order follows the machine's locale (`LC_ALL`
 *   under Node), so a sort could differ from one machine to the next.
 * The source text is scanned as is, comments included: write about these
 * forms in words.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CORE = ["parser", "scheduler", "kitchen", "analyzer"];

const FORBIDDEN: { name: string; pattern: RegExp }[] = [
	{ name: "lookaround", pattern: /\(\?(?:=|!|<=|<!)/ },
	{ name: "localeCompare", pattern: /\blocaleCompare\b/ },
];

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sourceFiles(path);
		return /\.[cm]?ts$/.test(name) ? [path] : [];
	});
}

describe("portability of the core packages", () => {
	const files = CORE.flatMap((pkg) =>
		sourceFiles(join(ROOT, "packages", pkg, "src")),
	);

	it("finds the sources", () => {
		expect(files.length).toBeGreaterThan(CORE.length);
	});

	for (const { name, pattern } of FORBIDDEN) {
		it(`uses no ${name}`, () => {
			const found = files.flatMap((file) =>
				readFileSync(file, "utf8")
					.split("\n")
					.flatMap((line, i) =>
						pattern.test(line) ? [`${relative(ROOT, file)}:${i + 1}`] : [],
					),
			);
			expect(found).toEqual([]);
		});
	}
});
