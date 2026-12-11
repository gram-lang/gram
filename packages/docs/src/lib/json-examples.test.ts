import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	CONTENT_DIR,
	checkExample,
	collectJsonExamples,
	type JsonExample,
	selectPath,
	splitValues,
	updatePage,
} from "./json-examples";
import {
	extractFences,
	parseFenceMeta,
	replaceFenceBody,
} from "./json-excerpt";

describe("extractFences", () => {
	const page = [
		"Intro",
		"",
		'```gram id="crepes" title="crepes.gram"',
		"Mix @flour{200g}.",
		"```",
		"",
		"1. Step",
		"",
		'   ```json from="crepes" stage="compiled"',
		"   {",
		'     "a": 1',
		"   }",
		"   ```",
		"",
		"````md",
		"```json",
		"{}",
		"```",
		"````",
	].join("\n");

	it("reads the language, the attributes and the body", () => {
		const fences = extractFences(page);
		expect(fences.map((f) => [f.lang, f.line, f.attrs])).toEqual([
			["gram", 3, { id: "crepes", title: "crepes.gram" }],
			["json", 9, { from: "crepes", stage: "compiled" }],
			["md", 15, {}],
		]);
	});

	it("removes the indentation of a fence inside a list item", () => {
		expect(extractFences(page)[1]!.body).toBe('{\n  "a": 1\n}');
	});

	it("keeps a fence shown inside a longer one as body", () => {
		expect(extractFences(page)[2]!.body).toBe("```json\n{}\n```");
	});

	it("writes a new body back at the fence's indentation", () => {
		const fence = extractFences(page)[1]!;
		const next = replaceFenceBody(page, fence, '{\n  "a": 2\n}');
		expect(extractFences(next)[1]!.body).toBe('{\n  "a": 2\n}');
		expect(next).toContain('   {\n     "a": 2\n   }\n   ```');
	});

	it("reads quoted and bare attributes", () => {
		expect(
			parseFenceMeta(`title="A b" check='off' path=sections.0 {1-3}`),
		).toEqual({ title: "A b", check: "off", path: "sections.0" });
	});
});

describe("selectPath and splitValues", () => {
	const output = { sections: [{ steps: [{ c: [1, 2] }, { c: [3] }] }] };

	it("follows keys and indices", () => {
		expect(selectPath(output, "sections.0.steps.1")).toEqual({ c: [3] });
	});

	it("flattens the arrays a * goes through", () => {
		expect(selectPath(output, "sections.0.steps.*.c.*")).toEqual([1, 2, 3]);
	});

	it("splits a block of several values", () => {
		expect(splitValues('{ "a": "}" }\n{ "b": [1] }\n')).toEqual([
			'{ "a": "}" }',
			'{ "b": [1] }',
		]);
		expect(splitValues('"basis": { "mass": 1 }')).toEqual([
			'"basis": { "mass": 1 }',
		]);
	});
});

/** A page of one ```gram source and one ```json block, checked in memory. */
function pageWith(source: string, meta: string, body: string) {
	const text = `\`\`\`gram id="src"\n${source}\n\`\`\`\n\n\`\`\`json ${meta}\n${body}\n\`\`\`\n`;
	const fences = extractFences(text);
	const example: JsonExample = {
		page: "test.mdx",
		lang: "en",
		fence: fences[1]!,
		label: "test.mdx:5",
	};
	return { text, fences, example };
}

describe("checkExample", () => {
	const source = "Bake at ^{350°F}, then ^{high heat}.";
	const tokens =
		'from="src" stage="compiled" path="sections.0.steps.0.content"';

	it("fails on an unclassified block", async () => {
		const { example, fences } = pageWith(source, "", "{}");
		expect(await checkExample(example, fences)).toMatchObject({
			status: "error",
			message: expect.stringContaining("unclassified"),
		});
	});

	it("needs a reason to leave a block unchecked", async () => {
		const { example, fences } = pageWith(source, 'check="off"', "{}");
		expect(await checkExample(example, fences)).toMatchObject({
			status: "error",
		});
		const off = pageWith(source, 'check="off" reason="hand-written"', "{}");
		expect(await checkExample(off.example, off.fences)).toEqual({
			status: "off",
			reason: "hand-written",
		});
	});

	it("fails on a source that is not on the page", async () => {
		const { example, fences } = pageWith(
			source,
			'from="nope" stage="ast"',
			"{}",
		);
		expect(await checkExample(example, fences)).toMatchObject({
			status: "error",
			message: expect.stringContaining('id="nope"'),
		});
	});

	it("checks several values as elements of an array, in order", async () => {
		const good = pageWith(
			source,
			tokens,
			'{ "type": "temperature", "celsius": 176.67 }\n{ "type": "temperature", "text": "high heat" }',
		);
		const verdict = await checkExample(good.example, good.fences);
		expect(verdict).toMatchObject({ status: "checked", mismatches: [] });

		const wrong = pageWith(
			source,
			tokens,
			'{ "type": "temperature", "celsius": 177 }\n{ "type": "temperature", "text": "high heat" }',
		);
		const fixed = await checkExample(wrong.example, wrong.fences);
		if (fixed.status !== "checked") throw new Error(fixed.status);
		expect(fixed.mismatches.length).toBeGreaterThan(0);
		expect(fixed.updated).toBe(
			'{ "type": "temperature", "celsius": 176.67 }\n{ "type": "temperature", "text": "high heat" }',
		);
	});

	it("reads one object set against an array as one of its elements", async () => {
		const { example, fences } = pageWith(
			source,
			tokens,
			'{ "type": "temperature", "text": "high heat" }',
		);
		expect(await checkExample(example, fences)).toMatchObject({
			status: "checked",
			mismatches: [],
		});
	});

	it("rewrites a page, but never a block whose shown key left the output", async () => {
		const stale = pageWith(
			source,
			tokens,
			'{ "type": "temperature", "celsius": 1 }',
		);
		const stalePage = updatePage(stale.text, [
			{
				example: stale.example,
				verdict: await checkExample(stale.example, stale.fences),
			},
		]);
		expect(stalePage.skipped).toEqual([]);
		expect(stalePage.text).toContain('"celsius": 176.67');

		const renamed = pageWith(
			source,
			tokens,
			'{ "type": "temperature", "degrees": 1 }',
		);
		const renamedPage = updatePage(renamed.text, [
			{
				example: renamed.example,
				verdict: await checkExample(renamed.example, renamed.fences),
			},
		]);
		expect(renamedPage.skipped).toEqual([renamed.example]);
		expect(renamedPage.text).toBe(renamed.text);
	});
});

describe("the JSON blocks of the docs", () => {
	const examples = collectJsonExamples();
	const pages = new Map<string, ReturnType<typeof extractFences>>();
	const fencesOf = (page: string) => {
		let fences = pages.get(page);
		if (!fences) {
			fences = extractFences(readFileSync(join(CONTENT_DIR, page), "utf-8"));
			pages.set(page, fences);
		}
		return fences;
	};

	it("are found in both languages", () => {
		const count = (lang: string) =>
			examples.filter((e) => e.lang === lang).length;
		expect(count("en")).toBeGreaterThan(0);
		expect(count("fr")).toBe(count("en"));
	});

	for (const example of examples) {
		it(`${example.label} matches the real output (bun run docs:json --update)`, async () => {
			const verdict = await checkExample(example, fencesOf(example.page));
			if (verdict.status === "error") throw new Error(verdict.message);
			if (verdict.status === "checked") {
				expect(verdict.mismatches.map((m) => m.message)).toEqual([]);
			}
		});
	}
});
