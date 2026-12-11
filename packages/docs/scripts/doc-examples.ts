/**
 * Checks the example blocks of the docs (```json, and the rendered previews
 * ```markdown, ```md, ```text), and the JSON excerpts of the homepage panels
 * (`homepage-copy.ts`), against the real output; and the `gram` commands
 * and `@gram-lang/*` imports of the docs and of the READMEs against the CLI
 * and the packages.
 *
 *   bun run docs:examples             list the blocks that differ
 *   bun run docs:examples --update    rewrite them with the real values
 *   bun run docs:examples <filter>    only the pages whose path contains <filter>
 *                                     ("homepage" for the homepage panels,
 *                                     "README" for the READMEs)
 *
 * `--update` never touches a `check="off"` block, and leaves alone a block
 * whose shown key left the output or changed type, or a preview whose slice
 * cannot be found again (that needs a person), or a command or an import
 * that does not exist. Review the result with `git diff`, as after `conformance:update`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	cliSpec,
	collectCommands,
	collectReadmeCommands,
	commandProblems,
} from "../src/lib/cli-examples";
import {
	checkHomepageOutputs,
	HOMEPAGE_COPY_PATH,
	updateHomepageCopy,
} from "../src/lib/homepage-outputs";
import {
	CONTENT_DIR,
	checkAllExamples,
	updatePage,
} from "../src/lib/doc-examples";
import {
	checkImports,
	collectImportBlocks,
	collectReadmeImportBlocks,
} from "../src/lib/ts-imports";

const args = process.argv.slice(2);
const update = args.includes("--update");
const filter = args.find((arg) => !arg.startsWith("--"));

let checked = 0;
let off = 0;
let failing = 0;
let written = 0;
/** What `--update` cannot fix: unclassified or broken blocks, renamed keys. */
let manual = 0;

for (const report of await checkAllExamples()) {
	if (filter && !report.page.includes(filter)) continue;
	for (const { example, verdict } of report.results) {
		if (verdict.status === "off") {
			off++;
			continue;
		}
		if (verdict.status === "error") {
			failing++;
			manual++;
			console.log(`✗ ${example.label}: ${verdict.message}`);
			continue;
		}
		checked++;
		if (verdict.mismatches.length === 0) continue;
		failing++;
		console.log(`✗ ${example.label}`);
		for (const mismatch of verdict.mismatches) {
			console.log(`    ${mismatch.message}`);
		}
	}
	if (!update) continue;
	const path = join(CONTENT_DIR, report.page);
	const text = readFileSync(path, "utf-8");
	const { text: next, skipped } = updatePage(text, report.results);
	for (const example of skipped) {
		manual++;
		console.log(
			`  ${example.label} not rewritten: ${
				example.kind === "json"
					? "a key it shows left the output or changed type"
					: "a slice it shows cannot be found in the output again"
			}, fix it by hand`,
		);
	}
	if (next !== text) {
		writeFileSync(path, next);
		written++;
		console.log(`  rewrote ${report.page}`);
	}
}

const spec = await cliSpec();
for (const { page, commands } of [
	...collectCommands(),
	...collectReadmeCommands(),
]) {
	if (filter && !page.includes(filter)) continue;
	const problems = commandProblems(spec, page, commands);
	checked += commands.length;
	failing += problems.length;
	manual += problems.length;
	for (const problem of problems) console.log(`✗ ${problem}`);
}

const importBlocks = [
	...collectImportBlocks(),
	...collectReadmeImportBlocks(),
].filter(
	(block) => !filter || block.page.includes(filter),
);
for (const problems of checkImports(importBlocks)) {
	checked++;
	if (problems.length > 0) failing++;
	manual += problems.length;
	for (const problem of problems) console.log(`✗ ${problem}`);
}

if (!filter || "homepage".includes(filter)) {
	const checks = await checkHomepageOutputs();
	for (const check of checks) {
		checked++;
		if (check.mismatches.length === 0) continue;
		failing++;
		console.log(`✗ homepage ${check.label}`);
		for (const mismatch of check.mismatches) {
			console.log(`    ${mismatch.message}`);
		}
	}
	if (update) {
		const text = readFileSync(HOMEPAGE_COPY_PATH, "utf-8");
		const { text: next, skipped } = updateHomepageCopy(text, checks);
		for (const check of skipped) {
			manual++;
			console.log(
				`  homepage ${check.label} not rewritten: it changed shape, fix it by hand`,
			);
		}
		if (next !== text) {
			writeFileSync(HOMEPAGE_COPY_PATH, next);
			written++;
			console.log("  rewrote src/data/homepage-copy.ts");
		}
	}
}

console.log(
	`\n${checked} checked, ${off} unchecked (check="off"), ${failing} to fix${update ? `, ${written} page(s) rewritten` : ""}.`,
);
if (update && written > 0) {
	console.log("Review the changes with `git diff`.");
}
process.exitCode = (update ? manual : failing) > 0 ? 1 : 0;
