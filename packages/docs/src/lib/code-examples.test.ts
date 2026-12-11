/**
 * The code of the docs checked against the packages of the branch: every
 * `gram` command (shell blocks and inline spans) names commands and options
 * that exist, and every `@gram-lang/*` import names packages and exports that
 * exist. The READMEs of `READMES` are checked the same way. Rebuild (`bun run build`) after changing a package: the checks read
 * the `dist/`.
 */
import { describe, expect, it } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
	cliSpec,
	collectCommands,
	collectReadmeCommands,
	commandProblems,
} from "./cli-examples";
import { READMES, REPO_ROOT } from "./doc-examples";
import {
	checkImports,
	collectImportBlocks,
	collectReadmeImportBlocks,
} from "./ts-imports";

const spec = await cliSpec();
const pages = collectCommands();

describe("the gram commands of the docs", () => {
	it("are found in both languages, in as many shell blocks", () => {
		const blocks = (lang: string) =>
			new Set(
				pages
					.filter((p) => p.lang === lang)
					.flatMap((p) =>
						p.commands
							.filter((c) => c.fence !== undefined)
							.map((c) => `${p.page}:${c.fence}`),
					),
			).size;
		expect(blocks("en")).toBeGreaterThan(0);
		expect(blocks("fr")).toBe(blocks("en"));
	});

	for (const { page, commands } of pages) {
		if (commands.length === 0) continue;
		it(`${page} names commands and options that exist`, () => {
			expect(commandProblems(spec, page, commands)).toEqual([]);
		});
	}
});

describe("the @gram-lang imports of the docs", () => {
	const blocks = collectImportBlocks();
	const problems = checkImports(blocks);
	const byPage = new Map<string, string[]>();
	blocks.forEach((block, b) => {
		byPage.set(block.page, [
			...(byPage.get(block.page) ?? []),
			...problems[b]!,
		]);
	});

	it("are found in both languages, in as many blocks", () => {
		const count = (lang: string) =>
			blocks.filter((b) => b.lang === lang).length;
		expect(count("en")).toBeGreaterThan(0);
		expect(count("fr")).toBe(count("en"));
	});

	for (const [page, found] of byPage) {
		it(`${page} imports packages and exports that exist`, () => {
			expect(found).toEqual([]);
		});
	}
});

describe("the READMEs", () => {
	it("are all listed: the root one and those of the packages", () => {
		const packages = readdirSync(join(REPO_ROOT, "packages"), {
			withFileTypes: true,
		})
			.filter((entry) => entry.isDirectory())
			.map((entry) => `packages/${entry.name}/README.md`)
			.filter((readme) =>
				readdirSync(join(REPO_ROOT, readme, "..")).includes("README.md"),
			);
		expect([...READMES].sort()).toEqual(["README.md", ...packages].sort());
	});

	for (const { page, commands } of collectReadmeCommands()) {
		if (commands.length === 0) continue;
		it(`${page} names gram commands and options that exist`, () => {
			expect(commandProblems(spec, page, commands)).toEqual([]);
		});
	}

	const blocks = collectReadmeImportBlocks();
	checkImports(blocks).forEach((problems, b) => {
		it(`${blocks[b]!.page}:${blocks[b]!.fence.line} imports packages and exports that exist`, () => {
			expect(problems).toEqual([]);
		});
	});
});
