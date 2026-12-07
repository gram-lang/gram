import { describe, expect, it } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { compile } from "@gram-lang/kitchen";
import { getAST } from "@gram-lang/parser";
import {
	prepareViews,
	render,
	toHTML,
	toMarkdown,
	toPrintHTML,
	toText,
	views,
} from "../src/index";

// A `lang` written as a POSIX locale (`fr_FR`, a recipe's `language:` key, a
// project's config) is not a BCP 47 tag: the locale-aware functions of the
// runtime throw on it. The renderer reads it as its tag, and anything it
// cannot read as English, as `getDictionary` does: it never throws (#399).

const compiled = compile(
	getAST(`---
title: Toast
---

## Butter ->&butter ~{-1d}

[Soften] Leave @?butter{10 g} out ~_{8-12h}.

## Toast

[Toast] Toast @bread{2 slices} for ~{3 min} and spread the &butter.
`),
);

const kitchen = {
	timeZone: "Europe/Paris",
	availability: { daily: [{ start: "07:00", end: "23:00" }] },
	now: "2026-10-10T08:00",
};

describe("a lang that is not a BCP 47 tag", () => {
	for (const lang of ["fr_FR", "fr_FR.UTF-8", "C", "not a tag"]) {
		it(`renders every view and format with lang "${lang}"`, () => {
			expect(() => toHTML(compiled, { lang })).not.toThrow();
			expect(() => toMarkdown(compiled, { lang })).not.toThrow();
			expect(() => toText(compiled, { lang })).not.toThrow();
			expect(() => toPrintHTML(compiled, { lang })).not.toThrow();
			for (const options of [
				{ lang },
				{ lang, kitchen, serveAt: "2026-10-11T09:00" },
			]) {
				const input = prepareViews(compiled, {}, options);
				for (const view of views) {
					for (const format of view.formats) {
						expect(() => render(view.id, input, format)).not.toThrow();
					}
				}
			}
		});
	}

	it("writes fr_FR in French, as fr-FR", () => {
		const options = { kitchen, serveAt: "2026-10-11T09:00" };
		for (const view of views) {
			for (const format of view.formats) {
				expect(
					render(
						view.id,
						prepareViews(compiled, {}, { ...options, lang: "fr_FR" }),
						format,
					),
				).toBe(
					render(
						view.id,
						prepareViews(compiled, {}, { ...options, lang: "fr-FR" }),
						format,
					),
				);
			}
		}
		expect(toMarkdown(compiled, { lang: "fr_FR" })).toContain("(optionnel)");
	});
});

// Every locale-aware call of the renderer reads its tag through `localeOf`,
// so a new one cannot bring the crash back.
describe("the locale-aware calls of the renderer", () => {
	const SRC = resolve(import.meta.dir, "../src");
	const filesIn = (dir: string): string[] =>
		readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
			entry.isDirectory()
				? entry.name === "gantt"
					? []
					: filesIn(join(dir, entry.name))
				: entry.name.endsWith(".ts")
					? [join(dir, entry.name)]
					: [],
		);
	// The clock reads the reader's locale with its own guard (`hourCycleOf`).
	const GUARDED = new Set(["shared/clock.ts"]);
	const CALL =
		/(?:toLocale(?:Lower|Upper)Case|new Intl\.[A-Za-z]+)\(\s*([^),\s]*)/g;

	it("pass a tag from localeOf", () => {
		const unguarded = filesIn(SRC)
			.filter((file) => !GUARDED.has(relative(SRC, file)))
			.flatMap((file) =>
				[...readFileSync(file, "utf-8").matchAll(CALL)]
					.filter((m) => !m[1]!.startsWith("localeOf("))
					.map((m) => `${relative(SRC, file)}: ${m[0]}`),
			);
		expect(unguarded).toEqual([]);
	});
});
