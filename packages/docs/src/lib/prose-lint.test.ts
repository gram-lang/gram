import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { lintProse } from "./prose-lint";

const CONTENT = fileURLToPath(new URL("../content", import.meta.url));

function pages(dir: string): string[] {
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) return pages(path);
		return /\.mdx?$/.test(entry) ? [path] : [];
	});
}

const rules = (text: string) =>
	lintProse(text).map((p) => `${p.line}:${p.rule}`);

describe("lintProse", () => {
	it("finds an em dash in the prose, in English and in French", () => {
		expect(rules("A sentence — with a dash.")).toEqual(["1:em-dash"]);
		expect(rules("Une phrase — avec un tiret.")).toEqual(["1:em-dash"]);
	});

	it("leaves code, quotes and the frontmatter alone", () => {
		const page = [
			"---",
			"title: Run sheet — Entremets",
			"---",
			"",
			"The title reads `Run sheet — Entremets`.",
			'| `title` | "Run sheet — Entremets" |',
			"| `title` | « Plan de marche — Entremets » |",
			"",
			"1. A step:",
			"",
			"   ```text",
			"   Thursday 20:00 — start Tue 13:37",
			"   ```",
			"",
			"~~~md",
			"- **butter** (115 g) — cold",
			"~~~",
			"<!-- a note — not prose -->",
		].join("\n");
		expect(rules(page)).toEqual([]);
	});

	it("finds a --- rule right before or after a heading, blank lines between or not", () => {
		expect(rules("Text.\n\n---\n\n## Heading\n\nText.")).toEqual([
			"3:rule-around-heading",
		]);
		expect(rules("## Heading\n---\nText.")).toEqual(["2:rule-around-heading"]);
		expect(rules("Text.\n\n---\n\nMore text.")).toEqual([]);
	});

	it("does not take the frontmatter's closing --- for a rule", () => {
		expect(rules("---\ntitle: T\n---\n\n## Heading")).toEqual([]);
	});

	it("leaves a template literal of the MDX alone, over several lines", () => {
		const page = [
			"<Playground",
			"  code={`---",
			"title: Loaf — country",
			"---",
			"",
			"## Dough",
			"`}",
			"/>",
			"",
			"Text — after.",
		].join("\n");
		expect(rules(page)).toEqual(["10:em-dash"]);
	});

	it("can leave the rules around headings out (the blog)", () => {
		expect(
			lintProse("Text.\n\n---\n\n## Heading", { rulesAroundHeadings: false }),
		).toEqual([]);
	});

	it("finds a <Term /> tag", () => {
		expect(rules('A <Term id="alap">word</Term>.')).toEqual(["1:term-tag"]);
		expect(rules("A `<Term />` in code is fine.")).toEqual([]);
	});
});

describe("the prose of the docs and the blog", () => {
	it("keeps the mechanical rules of AGENTS.md (no em dash, no rule around a heading, no <Term />)", () => {
		const problems = pages(CONTENT).flatMap((path) =>
			lintProse(readFileSync(path, "utf8"), {
				rulesAroundHeadings: !relative(CONTENT, path).startsWith("blog"),
			}).map((p) => `${relative(CONTENT, path)}:${p.line}: ${p.message}`),
		);
		expect(problems).toEqual([]);
	});
});
