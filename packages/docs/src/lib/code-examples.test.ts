/**
 * The code of the docs checked against the packages of the branch: every
 * `gram` command (shell blocks and inline spans) names commands and options
 * that exist. Rebuild the CLI (`bun run build`) after changing it: the check
 * reads its `dist/`.
 */
import { describe, expect, it } from "bun:test";
import { cliSpec, collectCommands, commandProblems } from "./cli-examples";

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
