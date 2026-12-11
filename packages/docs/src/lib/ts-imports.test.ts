import { describe, expect, it } from "bun:test";
import { extractFences } from "./json-excerpt";
import { blockImports, checkImports, importBlocks } from "./ts-imports";

/** The problems of a page made of one TypeScript block. */
function problems(body: string, meta = ""): string[] {
	const page = `Intro\n\n\`\`\`typescript ${meta}\n${body}\n\`\`\`\n`;
	return checkImports(importBlocks("p.mdx", extractFences(page))).flat();
}

describe("blockImports", () => {
	it("finds the @gram-lang declarations and their lines", () => {
		const body = [
			"import { readFileSync } from 'node:fs';",
			"import { compile } from '@gram-lang/kitchen';",
			"",
			"export { getAST } from '@gram-lang/parser';",
			"const x = 1;",
		].join("\n");
		expect(blockImports(body, 10)).toEqual([
			{ line: 11, text: "import { compile } from '@gram-lang/kitchen';" },
			{ line: 13, text: "export { getAST } from '@gram-lang/parser';" },
		]);
	});
});

describe("checkImports", () => {
	it("accepts the packages, subpaths and names that exist", () => {
		expect(
			problems(
				[
					"import { compile } from '@gram-lang/kitchen';",
					"import type { GramParseError } from '@gram-lang/parser';",
					"import * as renderer from '@gram-lang/renderer';",
					"import { findProjectRoot } from '@gram-lang/modules/node';",
					"import { lintDocument } from '@gram-lang/modules/lint';",
					"import grammar from '@gram-lang/parser/textmate' with { type: 'json' };",
					"import type { ViewsCapability } from '@gram-lang/language-server/protocol';",
					"export { describeCommands } from '@gram-lang/cli';",
					"const out = compile(ast);",
				].join("\n"),
			),
		).toEqual([]);
	});

	it("reports an unknown name or package", () => {
		const found = problems(
			[
				"import { compile, compileAll } from '@gram-lang/kitchen';",
				"import { x } from '@gram-lang/nope';",
			].join("\n"),
		);
		expect(found).toHaveLength(2);
		expect(found[0]).toStartWith("p.mdx:4 TS2724");
		expect(found[0]).toContain("'compileAll'");
		expect(found[1]).toStartWith("p.mdx:5 TS2307");
	});

	it("compiles each declaration on its own", () => {
		expect(
			problems(
				[
					"// Before",
					"import { compile } from '@gram-lang/kitchen';",
					"// After",
					"import { compile } from '@gram-lang/kitchen';",
				].join("\n"),
			),
		).toEqual([]);
	});

	it("wants a deprecated import declared, and only a deprecated one", () => {
		const gantt = "import { toGanttHTML } from '@gram-lang/renderer';";
		expect(problems(gantt)).toEqual([
			'p.mdx:4 toGanttHTML is deprecated: show its replacement, or declare it with deprecated="toGanttHTML" on the block',
		]);
		expect(problems(gantt, 'deprecated="toGanttHTML"')).toEqual([]);
		expect(
			problems(
				"import { compile } from '@gram-lang/kitchen';",
				'deprecated="compile"',
			),
		).toEqual([
			'p.mdx:3 deprecated="compile": compile is not deprecated, remove it from the attribute',
		]);
		expect(
			problems(gantt, 'deprecated="toGanttHTML summarizeChanges"'),
		).toEqual([
			'p.mdx:3 deprecated="summarizeChanges": the block does not import summarizeChanges',
		]);
	});

	it("says what to do once a declared API is removed", () => {
		const [found] = problems(
			"import { toGanttHTMLGone } from '@gram-lang/renderer';",
			'deprecated="toGanttHTMLGone"',
		);
		expect(found).toContain("TS2724");
		expect(found).toContain('drop the block or mark it check="off"');
		const [unlike] = problems(
			"import { zzz } from '@gram-lang/renderer';",
			'deprecated="zzz"',
		);
		expect(unlike).toContain("TS2305");
		expect(unlike).toContain('drop the block or mark it check="off"');
	});

	it('skips a block marked check="off"', () => {
		expect(
			problems(
				"import { x } from '@gram-lang/nope';",
				'check="off" reason="a future API"',
			),
		).toEqual([]);
	});
});
