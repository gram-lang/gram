import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	CONTENT_DIR,
	checkExample,
	collectExamples,
	type DocExample,
	exampleKind,
	previewOutput,
	previewRequest,
	selectPath,
	splitValues,
	updatePage,
} from "./doc-examples";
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

/** A page of one ```gram source and one example block, checked in memory. */
function pageWith(source: string, meta: string, body: string, lang = "json") {
	const text = `\`\`\`gram id="src"\n${source}\n\`\`\`\n\n\`\`\`${lang} ${meta}\n${body}\n\`\`\`\n`;
	const fences = extractFences(text);
	const kind = exampleKind(lang);
	if (!kind) throw new Error(`not an example: ${lang}`);
	const example: DocExample = {
		page: "test.mdx",
		lang: "en",
		kind,
		fence: fences[1]!,
		label: "test.mdx:5",
	};
	return { text, fences, example };
}

describe("exampleKind", () => {
	it("tells JSON from the previews, by the formats a screen shows as code", () => {
		expect(exampleKind("json")).toBe("json");
		expect(exampleKind("markdown")).toBe("preview");
		expect(exampleKind("md")).toBe("preview");
		expect(exampleKind("text")).toBe("preview");
		expect(exampleKind("gram")).toBeUndefined();
		expect(exampleKind("html")).toBeUndefined();
	});
});

describe("previewRequest", () => {
	const fence = (lang: string, meta: string) =>
		extractFences(`\`\`\`${lang} ${meta}\nx\n\`\`\``)[0]!;
	const error = (lang: string, meta: string) => {
		try {
			previewRequest(fence(lang, meta));
		} catch (e) {
			return (e as Error).message;
		}
		throw new Error("no error");
	};

	it("takes the format from the block's language and the settings from its attributes", () => {
		const request = previewRequest(
			fence(
				"text",
				'from="src" view="runSheet" miseEnPlace="upfront" bakersMath="false" title="Plan"',
			),
		);
		expect(request.view.id).toBe("runSheet");
		expect(request.format).toBe("text");
		expect(request.viewSettings).toEqual({ miseEnPlace: "upfront" });
		expect(request.recipeSettings).toEqual({ bakersMath: false });
		expect(previewRequest(fence("md", 'view="recipe"')).format).toBe(
			"markdown",
		);
	});

	it("fails on a view the registry does not have", () => {
		expect(error("markdown", 'view="recipes"')).toContain(
			"expected one of recipe, runSheet",
		);
	});

	it("fails on an attribute that is not a setting", () => {
		expect(error("markdown", 'view="recipe" miseenplace="upfront"')).toContain(
			'unknown attribute "miseenplace"',
		);
	});

	it("fails on a setting the view does not read, or a value it does not take", () => {
		expect(error("markdown", 'view="recipe" clock="24h"')).toContain(
			"does not read this setting",
		);
		expect(error("markdown", 'view="recipe" comments="maybe"')).toContain(
			"expected one of show, hide",
		);
		expect(error("markdown", 'view="recipe" bakersMath="yes"')).toContain(
			"expected one of true, false",
		);
	});
});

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

	it("names what a preview needs when it is unclassified", async () => {
		const { example, fences } = pageWith(source, "", "x", "markdown");
		expect(await checkExample(example, fences)).toMatchObject({
			status: "error",
			message: expect.stringContaining('view="..."'),
		});
	});

	it("fails on an attribute a JSON block does not know", async () => {
		const { example, fences } = pageWith(
			source,
			'from="src" stage="ast" view="recipe"',
			"{}",
		);
		expect(await checkExample(example, fences)).toMatchObject({
			status: "error",
			message: expect.stringContaining('unknown attribute "view"'),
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

/** A tea that imports a syrup: a source on two blocks of the page (E6). */
const TEA = `\`\`\`gram id="tea"
---
title: Tea
---

@use "./bases/syrup.gram" as &syrup

[Boil] Boil @water{250ml} for ~{3min}.

[Steep] Pour on @tea{2g}, add &syrup{20g} and let steep ~_{5min}.
\`\`\`

\`\`\`gram in="tea" title="bases/syrup.gram"
---
title: Syrup
---

## Syrup ->&syrup

[Melt] Melt @sugar{50g} in @water{50g} for ~{5min}.
\`\`\``;

/** A page of the tea and one preview block, checked in memory. */
function previewPage(
	meta: string,
	body = "x",
	{ lang = "markdown", page = "en", sources = TEA } = {},
) {
	const text = `${sources}\n\n\`\`\`${lang} ${meta}\n${body}\n\`\`\`\n`;
	const fences = extractFences(text);
	const example: DocExample = {
		page: "test.mdx",
		lang: page as DocExample["lang"],
		kind: "preview",
		fence: fences.at(-1)!,
		label: "test.mdx:30",
	};
	return { text, fences, example };
}

const output = ({ example, fences }: ReturnType<typeof previewPage>) =>
	previewOutput(example, fences);

const failure = async (page: ReturnType<typeof previewPage>) => {
	const verdict = await checkExample(page.example, page.fences);
	if (verdict.status !== "error") throw new Error(verdict.status);
	return verdict.message;
};

const RUN_SHEET = 'from="tea" view="runSheet" serve="2026-10-17 20:00"';

describe("checkExample on previews", () => {
	it("checks a slice of the view, and rewrites it from the output", async () => {
		const stale = previewPage(
			'from="tea" view="recipe"',
			"# Tea\n...\n1. **[Boil]** Boil **water** (250 ml) for 3 min.",
		);
		const verdict = await checkExample(stale.example, stale.fences);
		if (verdict.status !== "checked") throw new Error(verdict.status);
		expect(verdict.mismatches).toHaveLength(1);
		expect(verdict.updated).toContain(
			"**water** (250 ml, ~250 g) for ⏲️ 3\u00a0min.",
		);

		const fixed = previewPage('from="tea" view="recipe"', verdict.updated!);
		expect(await checkExample(fixed.example, fixed.fences)).toMatchObject({
			status: "checked",
			mismatches: [],
		});
	});

	it("writes the view in the page's language", async () => {
		const fr = await output(
			previewPage('from="tea" view="recipe"', "x", { page: "fr" }),
		);
		expect(fr).toContain("**Ingrédients**");
		expect(fr).not.toContain("**Ingredients**");
	});

	it("passes the settings written on the block to the view", async () => {
		const shown = await output(previewPage(RUN_SHEET, "x", { lang: "text" }));
		const upfront = await output(
			previewPage(`${RUN_SHEET} miseEnPlace="upfront"`, "x", { lang: "text" }),
		);
		expect(upfront).not.toBe(shown);
	});

	it("reads the files of a source from the blocks that carry in=", async () => {
		const sheet = await output(previewPage(RUN_SHEET, "x", { lang: "text" }));
		expect(sheet).toContain("SYRUP — syrup.gram");
		expect(sheet).toContain("[Melt] Melt sugar in water");
	});

	it("needs the path of a file of the source as its title", async () => {
		const page = previewPage(RUN_SHEET, "x", {
			lang: "text",
			sources: TEA.replace(' title="bases/syrup.gram"', ""),
		});
		expect(await failure(page)).toContain('in="tea" needs its path as title');
	});

	it("takes a stocked import as --stock does, and fails on a path no @use names", async () => {
		const stocked = await output(
			previewPage(`${RUN_SHEET} stock="./bases/syrup.gram"`, "x", {
				lang: "text",
			}),
		);
		expect(stocked).toContain("syrup, in stock");
		expect(stocked).not.toContain("[Melt]");
		expect(
			await failure(
				previewPage(`${RUN_SHEET} stock="./bases/sirup.gram"`, "x", {
					lang: "text",
				}),
			),
		).toContain("bases/sirup.gram is not a @use of the recipe");
	});

	it("takes the kitchen hours as --available does", async () => {
		const late = await output(
			previewPage(`${RUN_SHEET} available="18:00-19:00"`, "x", {
				lang: "text",
			}),
		);
		expect(late).toContain("falls when you are not available");
		expect(
			await failure(
				previewPage(`${RUN_SHEET} available="8-22"`, "x", { lang: "text" }),
			),
		).toContain('available="8-22"');
	});

	it("lists the serving times gram plan --find finds", async () => {
		const list = await output(
			previewPage(
				'from="tea" view="runSheet" find="2026-10-15/2026-10-16" mealTimes="12:30,20:00"',
				"x",
				{ lang: "text" },
			),
		);
		expect(list.split("\n")).toHaveLength(4);
		expect(list).toContain("Thursday, October 15 12:30");
		expect(list).toContain("Friday, October 16 20:00");
	});

	it("fails on a search that does not fit the block", async () => {
		const text = { lang: "text" };
		expect(
			await failure(
				previewPage('from="tea" view="recipe" find="2026-10-15/2026-10-16"'),
			),
		).toContain("the recipe view is not a plan");
		expect(
			await failure(
				previewPage(`${RUN_SHEET} find="2026-10-15/2026-10-16"`, "x", text),
			),
		).toContain('no serve="..."');
		expect(
			await failure(
				previewPage('from="tea" view="runSheet" find="2026-10-15"', "x", text),
			),
		).toContain("a start and an end");
		expect(
			await failure(previewPage(`${RUN_SHEET} mealTimes="20:00"`, "x", text)),
		).toContain('goes with find="..."');
	});

	it("rewrites a page, but never a preview whose slice left the output", async () => {
		const gone = previewPage(
			'from="tea" view="recipe"',
			"## Notes\n\nKeep it cool.",
		);
		const verdict = await checkExample(gone.example, gone.fences);
		expect(verdict).toMatchObject({ status: "checked", updated: null });
		const updated = updatePage(gone.text, [{ example: gone.example, verdict }]);
		expect(updated.skipped).toEqual([gone.example]);
		expect(updated.text).toBe(gone.text);
	});
});

describe("the example blocks of the docs", () => {
	const all = collectExamples();
	const pages = new Map<string, ReturnType<typeof extractFences>>();
	const fencesOf = (page: string) => {
		let fences = pages.get(page);
		if (!fences) {
			fences = extractFences(readFileSync(join(CONTENT_DIR, page), "utf-8"));
			pages.set(page, fences);
		}
		return fences;
	};
	const count = (kind: string, lang: string) =>
		all.filter((e) => e.kind === kind && e.lang === lang).length;

	it("are found in both languages", () => {
		for (const kind of ["json", "preview"]) {
			expect(count(kind, "en")).toBeGreaterThan(0);
			expect(count(kind, "fr")).toBe(count(kind, "en"));
		}
	});

	for (const example of all) {
		it(`${example.label} matches the real output (bun run docs:examples --update)`, async () => {
			const verdict = await checkExample(example, fencesOf(example.page));
			if (verdict.status === "error") throw new Error(verdict.message);
			if (verdict.status === "checked") {
				expect(verdict.mismatches.map((m) => m.message)).toEqual([]);
			}
		});
	}
});
