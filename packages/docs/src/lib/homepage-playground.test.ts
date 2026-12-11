import { describe, expect, it } from "bun:test";
import { formatNumber } from "@gram-lang/i18n";
import { describeRunSheet, toText } from "@gram-lang/renderer";
import { TIMED_VIEW_ID } from "../components/playground/outputs";
import { homepageCopy } from "../data/homepage-copy";
import {
	homepagePreviews,
	type PreviewSegment,
} from "../data/homepage-previews";
import { asJson, LANGS, loadDemo, runSheetOf } from "./homepage-outputs";
import { buildHomepagePlaygroundUrls } from "./homepage-playground";
import { matchExcerpt } from "./json-excerpt";

/** A step of a preview, as the `text` format of the recipe view writes it. */
function stepAsText(action: string, text: PreviewSegment[]): string {
	const withQty = (name: string, ...details: (string | undefined)[]) =>
		[name, ...details.filter(Boolean).map((d) => `(${d})`)].join(" ");
	const body = text
		.map((part) =>
			typeof part === "string"
				? part
				: "ingredient" in part
					? withQty(part.ingredient, part.qty, part.prep)
					: "ref" in part
						? withQty(part.ref, part.qty)
						: "yields" in part
							? `→ ${part.yields}`
							: part.value,
		)
		.join("");
	return `[${action}] ${body}`.replace(/\s+/g, " ").trim();
}

/** The steps of each section of the `text` format, in order. */
function stepsBySection(text: string): string[][] {
	const sections: string[][] = [];
	for (const line of text.split("\n")) {
		if (line.startsWith("─── ")) sections.push([]);
		const step = /^\s+\d+\. (\[.+)$/.exec(line);
		if (step?.[1] && sections.length > 0) {
			sections.at(-1)?.push(step[1].replace(/\s+/g, " ").trim());
		}
	}
	return sections;
}

describe("homepage Playground URLs", () => {
	for (const lang of LANGS) {
		it(`generates valid, compilable Playground links for ${lang}`, async () => {
			const urls = buildHomepagePlaygroundUrls(lang, homepageCopy[lang]);
			const expectedPrefix = lang === "fr" ? "/fr/play#demo=" : "/play#demo=";

			for (const [key, url] of Object.entries(urls)) {
				expect(url.startsWith(expectedPrefix)).toBe(true);
				const { state, result } = await loadDemo(url);

				// Every homepage recipe opens with a real title, and none warns
				// (no unknown ingredient, no deprecated key).
				expect(typeof result.meta?.title).toBe("string");
				expect(String(result.meta?.title).trim().length).toBeGreaterThan(0);
				expect(result.warnings).toEqual([]);

				if (key === "modules") {
					expect(state.files.size).toBe(3);
					expect(result.modules?.[0]?.scaleFactor).toBe(0.5);
				}
				if (key === "schedule") {
					expect(state.outputId).toBe(TIMED_VIEW_ID);
				}
			}
		});

		it(`shows each file name once on the ${lang} page`, () => {
			const copy = homepageCopy[lang];
			const names = [
				copy.recipeFileName,
				copy.modulesFileName,
				copy.scheduleFileName,
				copy.scaleFileName,
				copy.nutritionFileName,
			];
			expect(new Set(names).size).toBe(names.length);
		});
	}
});

describe("homepage examples match the real output", () => {
	for (const lang of LANGS) {
		const copy = homepageCopy[lang];
		const preview = homepagePreviews[lang];
		const urls = buildHomepagePlaygroundUrls(lang, copy);

		it(`modules panel (${lang})`, async () => {
			const { result } = await loadDemo(urls.modules);
			const messages = matchExcerpt(copy.modulesOutput, asJson(result));
			expect(messages.map((m) => m.message)).toEqual([]);

			const sections = result.sections ?? [];
			expect(preview.modules.sections.map((s) => s.title)).toEqual(
				sections.map((s) => s.title),
			);
			preview.modules.sections.forEach((shown, i) => {
				const module = sections[i]?.module;
				const scale = result.modules?.find(
					(m) => m.binding === module?.binding,
				)?.scaleFactor;
				expect(shown.file).toBe(module?.uri.replace(/^\//, ""));
				expect(shown.scale).toBe(scale === 1 ? undefined : scale);
			});
			expect(
				preview.modules.sections.map((s) =>
					s.steps.map((step) => stepAsText(step.action, step.text)),
				),
			).toEqual(stepsBySection(toText(result, { lang })));

			// The quantity a scaled base was written with is the one of its
			// file, and scales to the quantity shown.
			const amount = (qty: string) => Number.parseFloat(qty.replace(",", "."));
			for (const section of preview.modules.sections) {
				for (const step of section.steps) {
					for (const part of step.text) {
						if (typeof part === "string" || !("from" in part) || !part.from)
							continue;
						expect(section.file).toBe(copy.modulesBaseFileName);
						expect(copy.modulesBaseCode).toContain(
							`@${part.ingredient}{${part.from.replace(/\s+/g, "")}}`,
						);
						expect(amount(part.from) * (section.scale ?? 1)).toBe(
							amount(part.qty ?? ""),
						);
					}
				}
			}
		});

		it(`schedule panel (${lang})`, async () => {
			const { result } = await loadDemo(urls.schedule);
			const sheet = runSheetOf(result, lang);
			const messages = matchExcerpt(copy.scheduleOutput, asJson(sheet));
			expect(messages.map((m) => m.message)).toEqual([]);

			const model = describeRunSheet(sheet, result, { lang });
			expect(preview.schedule).toEqual({
				title: sheet.recipes[0]?.title ?? "",
				subtitle: model.subtitle ?? "",
				summary: model.summary ?? "",
				rows: model.schedule,
			});
		});

		it(`scale panel (${lang})`, async () => {
			const { result } = await loadDemo(urls.scale);
			const messages = matchExcerpt(copy.scaleOutput, asJson(result));
			expect(messages.map((m) => m.message)).toEqual([]);

			const items = result.shopping_list;
			expect(
				preview.scale.rows.map((row) => ({
					name: row.name.toLowerCase(),
					bakersPercentage: row.bakersPercentage,
					estimate: row.estimate ?? false,
					reference: row.reference ?? false,
				})),
			).toEqual(
				items.map((item) => ({
					name: String(item.name).toLowerCase(),
					bakersPercentage: item.bakersPercentage,
					estimate: item.isEstimate,
					reference: item.modifiers?.includes("bakers_percentage") ?? false,
				})),
			);
			preview.scale.rows.forEach((row, i) => {
				const item = items[i];
				// "2 sprigs" for 2 `sprig`: the cook's plural, the real number and unit.
				expect(row.qty).toStartWith(
					`${formatNumber(Number(item?.qty), lang)} ${item?.unit}`,
				);
				if (row.ratio) {
					const [count, per] = row.ratio.split(" / ");
					expect(copy.scaleInput).toContain(
						`{${count} ${item?.unit} / ${per?.replace(" ", "")} `,
					);
				}
			});
		});

		it(`nutrition panel (${lang})`, async () => {
			const { result } = await loadDemo(urls.nutrition);
			const messages = matchExcerpt(copy.nutritionOutput, asJson(result));
			expect(messages.map((m) => m.message)).toEqual([]);

			expect(preview.nutrition.ingredients).toEqual(
				result.shopping_list.map((item) => ({
					name: String(item.name).toLowerCase(),
					written: `${formatNumber(Number(item.qty), lang)} ${item.unit}`,
					mass: Math.round(Number(item.normalizedMass) * 10) / 10,
				})),
			);
			const nutrition = result.metrics?.nutrition;
			expect(preview.nutrition.per100g).toEqual(nutrition?.per100g);
			expect(preview.nutrition.perPortion).toEqual(nutrition?.perPortion);
		});
	}
});
