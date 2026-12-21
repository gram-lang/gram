import { fillTemplate, getDictionary, localeOf } from "@gram-lang/i18n";
import {
	type FrontmatterCount,
	readFrontmatterCount,
	wholePortions,
} from "@gram-lang/kitchen";
import type { RenderableCompilationResult } from "../types";

/** A count as a view writes it: `6-7`, `4`. */
function writeCount(count: FrontmatterCount): string {
	return count.kind === "range"
		? `${count.min}-${count.max}`
		: String(count.value);
}

/**
 * The portions as a view shows them: as written, and once the recipe is
 * scaled, the whole portions of a range's upper bound (`8-9.33` shows `8-9`,
 * one number when that count is the low bound, RFC format 2, 4.2.1). A value
 * Gram cannot read as a count is shown as written. `undefined` when the
 * recipe gives no `portions`.
 */
export function shownPortions(
	data: RenderableCompilationResult,
): string | undefined {
	const portions = (data.meta as Record<string, unknown> | undefined)?.portions;
	if (portions === undefined || portions === null || String(portions) === "") {
		return undefined;
	}
	const count = readFrontmatterCount(String(portions));
	if (!count || !isScaled(data)) return String(portions);
	return writeCount(wholePortions(count));
}

/** Whether the recipe was scaled by a factor other than 1. */
function isScaled(data: RenderableCompilationResult): boolean {
	const scale = data.scaleFactor;
	return typeof scale === "number" && scale > 0 && Math.abs(scale - 1) > 1e-6;
}

/**
 * The portions of the recipe in words (`4 portions`), with the scale when the
 * recipe was scaled (`6 portions (×1.5)`). `undefined` when the recipe gives
 * no `portions`.
 */
export function portionsLabel(
	data: RenderableCompilationResult,
	lang?: string,
): string | undefined {
	const count = shownPortions(data);
	if (count === undefined) return undefined;
	const t = getDictionary(lang).renderer;
	// The word agrees with the count ("1 portion", "4 portions"), as the
	// hero bar's stepper does: a template with the plural written in it gave
	// "1 portions".
	const unit = portionsUnit(count, lang);
	if (isScaled(data)) {
		return fillTemplate(t.servingsScaled, {
			count,
			unit,
			factor: new Intl.NumberFormat(localeOf(lang), {
				maximumFractionDigits: 2,
			}).format(data.scaleFactor as number),
		});
	}
	return fillTemplate(t.servings, { count, unit });
}

/**
 * The word for the portions alone, after a count written next to it
 * ("portions", "portion"), in the plural form the count takes in that
 * language: French says "1,5 portion", English "1.5 portions". A range agrees
 * with its upper bound ("1-2 portions"). A value Gram cannot read as a count
 * takes the plural.
 */
export function portionsUnit(count: unknown, lang?: string): string {
	const units = getDictionary(lang).renderer.portionsUnit;
	const read =
		typeof count === "number"
			? { kind: "single" as const, value: count }
			: readFrontmatterCount(String(count));
	if (!read || !(read.kind === "range" || Number.isFinite(read.value)))
		return units.other;
	const n = read.kind === "range" ? read.max : read.value;
	const category = new Intl.PluralRules(localeOf(lang)).select(n);
	return category === "one" ? units.one : units.other;
}

/** A scale factor as the hero bar shows it: "×1.5", "×0,5". */
export function formatScaleFactor(factor: number, lang?: string): string {
	return `×${new Intl.NumberFormat(localeOf(lang), { maximumFractionDigits: 2 }).format(factor)}`;
}
