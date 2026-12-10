import type { OutputId } from "@gram-lang/renderer";
import { TIMED_VIEW_ID } from "../components/playground/outputs";
import type { HomepageCopy } from "../data/homepage-copy";
import {
	type PlaygroundLocale,
	buildPlaygroundUrl,
	ensureFrontmatterTitle,
} from "./playground-url";

export interface HomepagePlaygroundUrls {
	hero: string;
	modules: string;
	schedule: string;
	scale: string;
	nutrition: string;
}

/**
 * Generates static build-time Playground URLs for the Homepage hero and
 * the 4 "Gram in practice" panels.
 */
export function buildHomepagePlaygroundUrls(
	lang: PlaygroundLocale,
	copy: HomepageCopy,
): HomepagePlaygroundUrls {
	const ids =
		lang === "fr"
			? {
					hero: "cremeux-citron",
					modules: "tarte-citron",
					schedule: "tarte-citron-planning",
					scale: "pain-de-campagne",
					nutrition: "chantilly-fr",
				}
			: {
					hero: "lemon-curd",
					modules: "lemon-tart",
					schedule: "lemon-tart-schedule",
					scale: "country-loaf",
					nutrition: "chantilly",
				};

	return {
		hero: buildPlaygroundUrl({
			lang,
			demo: ids.hero,
			code: copy.recipeCode,
			filename: copy.recipeFileName,
			title: copy.recipeTitle,
		}),
		modules: buildPlaygroundUrl({
			lang,
			demo: ids.modules,
			files: {
				[copy.modulesFileName]: copy.modulesInput,
				[copy.modulesBaseFileName]: copy.modulesBaseCode,
				[copy.modulesCurdFileName]: ensureFrontmatterTitle(
					copy.recipeCode,
					copy.recipeTitle,
				),
			},
			entry: copy.modulesFileName,
			title: copy.modulesTitle,
		}),
		schedule: buildPlaygroundUrl({
			lang,
			demo: ids.schedule,
			code: copy.scheduleInput,
			filename: copy.scheduleFileName,
			view: TIMED_VIEW_ID as OutputId,
		}),
		scale: buildPlaygroundUrl({
			lang,
			demo: ids.scale,
			code: copy.scaleInput,
			filename: copy.scaleFileName,
			title: copy.scaleTitle,
			db: copy.scaleDb,
			options: { bakersMath: true },
		}),
		nutrition: buildPlaygroundUrl({
			lang,
			demo: ids.nutrition,
			code: copy.nutritionInput,
			filename: copy.nutritionFileName,
			title: copy.nutritionTitle,
			db: copy.nutritionDb,
			options: {
				massStandardization: true,
				nutritionEstimation: true,
			},
		}),
	};
}
