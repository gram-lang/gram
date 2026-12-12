import {
	type StepToken,
	temperatureCelsius,
	tokenKind,
} from "@gram-lang/kitchen";
import type { RenderContext, TextStyle } from "../types";
import {
	escapeHtml,
	escapeMarkdownHtml,
	getQty,
	describeTemperature,
	formatTimerDuration,
	largerAmount,
	isWrittenInMetricMass,
	formatRelative,
	formatGrams,
	gramDecimals,
	roundGrams,
} from "./utils";
import { formatUsageQuantity, quantityContext } from "./quantity";
import {
	formatNumber,
	getDictionary,
	localeOf,
	isTermValue,
} from "@gram-lang/i18n";

import { DEFAULT_ICONS } from "./icons";
import { type TooltipRow, tooltipCardAttrs } from "./tooltip-card";

export { DEFAULT_ICONS };

/**
 * What `formatElement` writes: HTML, Markdown, or plain text (the `text`
 * format, for a terminal or a plain file: no markup, no escaping, no icons).
 */
export type ElementFormat = "html" | "md" | "text";

/** A piece of plain text, set apart as the surface asked (`TextStyle`). */
function styled(
	context: RenderContext,
	kind: keyof TextStyle,
	text: string,
): string {
	return context.textStyle?.[kind]?.(text) ?? text;
}

/**
 * A name and its quantity in the `text` format: in a column when the list asks
 * for one (`textColumn`, the name padded to it), between parentheses in a
 * sentence (`flour (200 g)`). The name is measured before it is styled.
 */
function textRow(
	context: RenderContext,
	name: string,
	styledName: string,
	detail: string,
): string {
	if (!detail) return styledName;
	if (context.textColumn === undefined) return `${styledName} (${detail})`;
	const gap = " ".repeat(Math.max(1, context.textColumn - name.length + 1));
	return `${styledName}${gap}${detail}`;
}

/** How an estimated mass was obtained, in the reader's words. */
function massMethodLabel(
	conversionMethod: string,
	t: ReturnType<typeof getDictionary>,
): string | undefined {
	if (conversionMethod === "density") return t.renderer.massMethodDensity;
	if (conversionMethod === "unit_weight")
		return t.renderer.massMethodUnitWeight;
	return undefined;
}

/**
 * The tooltip of an ingredient in a step. What the text of the step already
 * says is not repeated: the quantity and its mass only when the step hides
 * them (`hideIngredientQty`), except an estimated mass, whose "~" the
 * tooltip explains (converted with an average density...).
 */
/**
 * The tooltip row of an amount that comes from another ingredient (`70% of
 * flour`, `1 / 100 g of flour`), or of a proportional time. Only once the
 * amount is resolved: one not resolved is already what the step (or the
 * Quantity row, quantities hidden) shows.
 */
function relativeRow(item: any, context: RenderContext): TooltipRow[] {
	const t = getDictionary(context.lang);
	const formula = item.formula;
	const source =
		item.type === "timer"
			? item.ratio
			: formula && "ratio" in formula
				? formula.ratio
				: formula && "percent" in formula
					? {
							type: "RelativeQuantity",
							percent: formula.percent,
							target: formula.target,
						}
					: undefined;
	if (!source) return [];
	const resolved =
		item.type === "timer" ? item.minutes !== undefined : isTermValue(item.qty);
	if (!resolved) return [];
	const value = formatRelative(source, context.lang);
	return value ? [{ label: t.renderer.tooltipRatio, value }] : [];
}

function ingredientTooltip(
	item: any,
	context: RenderContext,
	f: {
		name: string;
		originalQtyStr: string;
		normalizedMass: number | null;
		isEstimate: boolean;
		conversionMethod: string;
		massAddsInfo: boolean;
		prep: string;
		isOptional: boolean;
	},
): string {
	const t = getDictionary(context.lang);
	const hidden = !!context.hideIngredientQty;
	const rows: TooltipRow[] = [];

	if (hidden) {
		if (item.bakersPercentage !== undefined) {
			rows.push({
				label: t.renderer.tooltipBakers,
				value: `${formatNumber(item.bakersPercentage, context.lang, 1)}%`,
			});
			const absolute =
				f.originalQtyStr ||
				(f.normalizedMass !== null
					? formatGrams(f.normalizedMass, context.lang)
					: "");
			if (!context.bakersMathOnly && absolute) {
				rows.push({ label: t.renderer.quantity, value: absolute });
			}
		} else if (f.originalQtyStr) {
			rows.push({ label: t.renderer.quantity, value: f.originalQtyStr });
		}
	}

	if (f.massAddsInfo && f.normalizedMass !== null && (hidden || f.isEstimate)) {
		rows.push({
			label: t.renderer.tooltipMass,
			value: `${f.isEstimate ? "~" : ""}${formatGrams(f.normalizedMass, context.lang)}`,
			detail: f.isEstimate ? massMethodLabel(f.conversionMethod, t) : undefined,
		});
	}

	rows.push(...relativeRow(item, context));

	if (f.prep) {
		rows.push({ label: t.renderer.tooltipPreparation, value: f.prep });
	}

	// A part of a composite (the yolks of the eggs): what it is taken from.
	const composite = item.composite;
	if (composite?.parent) {
		const parentName =
			context.registry?.ingredients?.[composite.parent]?.name ||
			composite.parent;
		const parentAmount = formatUsageQuantity(
			{
				qty: composite.quantity,
				unit: composite.unit,
				parts: composite.parts,
			},
			{ ...quantityContext(context), buying: false },
		);
		const parentQty = parentAmount ? `${parentAmount} ` : "";
		rows.push({
			label: t.renderer.tooltipTakenFrom,
			value: `${parentQty}${parentName}`,
		});
	}

	return tooltipCardAttrs(
		{
			title: f.name,
			rows,
			badges: f.isOptional ? [t.renderer.optional] : [],
		},
		t.renderer.colon,
	);
}

/**
 * The icon of an element and its label, in HTML. A view that draws no icon
 * (the run sheet) gets the label alone: a space before it would part it from
 * what it is written against (`l'&insert`, `(~{10min})`).
 */
const iconed = (icon: string, label: string): string =>
	icon ? `${icon} ${label}` : label;

/**
 * An element of a step and the note glued to it (a temperature, a target
 * state), in HTML. The note sits outside the element, which may never wrap:
 * held with it in a group of its own, it may go to the next line
 * (`.gram-nobr` only keeps its direct text unbreakable).
 */
function withNote(html: string, note: string, context: RenderContext): string {
	if (!note) return html;
	const groupClass = context.classes?.noteGroup || "note-group";
	const prepClass = context.classes?.prepText || "prep";
	return `<span class="${groupClass}">${html} <span class="${prepClass}">(${escapeHtml(note)})</span></span>`;
}

/** The note glued to an element, in Markdown or plain text: ` (note)`. */
function noteSuffix(note: string, format: ElementFormat): string {
	if (!note) return "";
	return ` (${format === "text" ? note : escapeMarkdownHtml(note)})`;
}

const strategies: Record<
	string,
	(item: any, format: ElementFormat, context: RenderContext) => string
> = {
	ingredient: (item, format, context) => {
		const t = getDictionary(context.lang);
		const registry = context.registry || {};
		const ingredients = registry.ingredients || {};
		const def = ingredients[item.id];

		// The recipe's own declared name (preserved through shopping-list
		// aggregation even when `.id` gets rewritten to a canonical id) always
		// wins over a registry lookup — the registry is keyed by the recipe's
		// original ids and misses once `.id` becomes canonical, which used to
		// silently fall back to that canonical (often English) id.
		const baseName =
			item.name || def?.name || item.id || t.renderer.unknownIngredient;
		const name = item.alias || baseName;

		// item.parent/item.parentPreparation are only ever populated by the
		// section/mise-en-place aggregation pipeline (never the shopping list or
		// inline step text), so gating on their presence is inherently scoped to
		// that context. parentPreparation describes the PARENT (e.g. "cut in
		// half"), distinct from item.preparation which describes this ingredient
		// itself — the two are folded into one parenthetical for display.
		let parentSuffixMd = "";
		let parentSuffixHtml = "";
		let parentDataAttr = "";
		if (item.parent) {
			const parentLabel = item.parentPreparation
				? `${item.parent}, ${item.parentPreparation}`
				: item.parent;
			const parentClass =
				context.classes?.compositeParentText || "composite-parent";
			parentSuffixMd = ` (${parentLabel})`;
			parentSuffixHtml = ` <span class="${parentClass}">(${escapeHtml(parentLabel)})</span>`;
			parentDataAttr = ` data-parent="${escapeHtml(item.parent)}"`;
			if (item.parentPreparation) {
				parentDataAttr += ` data-parent-preparation="${escapeHtml(item.parentPreparation)}"`;
			}
		}

		const prep = item.preparation || "";
		const isOptional = item.modifiers?.includes("optional");

		let normalizedMass = null;
		let isEstimate = false;
		let conversionMethod = "";
		if (item.normalizedMass) {
			normalizedMass = roundGrams(item.normalizedMass);
			isEstimate = !!item.isEstimate;
			conversionMethod = item.conversionMethod || "";
		}
		// The standardized mass as shown: one decimal, in the reader's language.
		const grams =
			normalizedMass !== null
				? formatNumber(
						normalizedMass,
						context.lang,
						gramDecimals(normalizedMass),
					)
				: "";

		// A shopping list is what you buy: 1000 g or more in kg, 1000 ml or
		// more in l. Elsewhere a quantity is what you weigh, and stays as is.
		const buying = context.formatMode === "shopping-list";
		// The amount, with the quantities that could not be added to it.
		const originalQtyStr = formatUsageQuantity(item, quantityContext(context));
		let plainQty = originalQtyStr;

		if (item.bakersPercentage !== undefined) {
			const perc = `${formatNumber(item.bakersPercentage, context.lang, 1)}%`;
			let absMass = "";
			if (normalizedMass !== null) absMass = `${grams}g`;
			else absMass = originalQtyStr;
			plainQty = context.bakersMathOnly ? perc : `${perc} (${absMass})`;
		}

		// The standardized mass, next to the quantity as written, wherever it
		// tells something the written quantity doesn't: not for a quantity
		// already a metric weight (g, kg, mg), nor for a relative one (its mass is derived), nor
		// with baker's percentages (`plainQty` already carries the mass).
		const massAddsInfo =
			normalizedMass !== null &&
			conversionMethod !== "relative" &&
			!isWrittenInMetricMass(item, context.lang);
		const massText =
			massAddsInfo && item.bakersPercentage === undefined
				? `${isEstimate ? (format === "text" ? "≈" : "~") : ""}${
						(buying &&
							normalizedMass !== null &&
							largerAmount(normalizedMass, "g", context.lang)) ||
						`${grams} g`
					}`
				: "";
		// The quantity written in a sentence or a Markdown list: as written,
		// then the mass when it adds something (`250 ml, ~147.5 g`).
		const textQty = [plainQty, massText].filter(Boolean).join(", ");

		let htmlQty = plainQty;
		let htmlBakersBadge = "";

		if (format === "html" && item.bakersPercentage !== undefined) {
			const perc = `${formatNumber(item.bakersPercentage, context.lang, 1)}%`;
			if (context.bakersMathOnly) {
				htmlQty = perc;
			} else {
				htmlQty =
					originalQtyStr || (normalizedMass !== null ? `${grams}g` : "");
				const bpClass = context.classes?.bakersBadge || "bakers-badge";
				htmlBakersBadge = ` <span class="${bpClass}" data-tooltip="${escapeHtml(t.renderer.bakersPercentage)}">${perc}</span>`;
			}
		}

		if (format === "html") {
			const baseClass = item.type === "reference" ? "reference" : "ingredient";
			const className =
				item.type === "reference"
					? context.classes?.reference || baseClass
					: context.classes?.ingredient || baseClass;

			const mode = context.formatMode || "inline";

			if (mode === "inline") {
				let html = `<span class="${className}" data-name="${escapeHtml(baseName)}"${parentDataAttr}`;
				html += ingredientTooltip(item, context, {
					name,
					originalQtyStr,
					normalizedMass,
					isEstimate,
					conversionMethod,
					massAddsInfo,
					prep,
					isOptional: !!isOptional,
				});
				html += `>${escapeHtml(name)}${parentSuffixHtml}`;
				// Written in the text of the step, as in Markdown, so it is there
				// on paper too; the tooltip keeps the details.
				if (!context.hideIngredientQty && textQty) {
					const qtyClass = context.classes?.stepQuantity || "step-quantity";
					html += ` <span class="${qtyClass}">(${escapeHtml(textQty)})</span>`;
				}
				html += `</span>`;
				return html;
			} else {
				let html = `<span class="${className}" data-name="${escapeHtml(baseName)}"${parentDataAttr}>${escapeHtml(name)}${parentSuffixHtml}`;

				if (!context.hideIngredientQty && htmlQty) {
					html += ` <span class="quantity">${escapeHtml(htmlQty)}</span>`;
				}

				if (htmlBakersBadge) {
					html += htmlBakersBadge;
				}

				if (massAddsInfo) {
					let display = `${grams}g`;
					if (isEstimate) display = `~${display}`;
					const badgeClass = context.classes?.massBadge || "mass-badge";
					html += ` <span class="${badgeClass}" data-tooltip="${escapeHtml(t.renderer.standardizedMass)}: ${grams}g">${display}</span>`;
				}

				if (prep && mode !== "shopping-list") {
					const prepClass = context.classes?.prepText || "prep";
					if (mode === "mise-en-place") {
						html += ` <span class="${prepClass}">&mdash; ${escapeHtml(prep)}</span>`;
					} else {
						html += ` <span class="${prepClass}">(${escapeHtml(prep)})</span>`;
					}
				}
				if (isOptional) {
					const optClass = context.classes?.optionalText || "opt";
					html += ` <span class="${optClass}">(${t.renderer.optional.toLocaleLowerCase(localeOf(context.lang))})</span>`;
				}
				html += `</span>`;
				return html;
			}
		} else if (format === "text") {
			const mode = context.formatMode || "inline";
			const label = name + parentSuffixMd;
			const styledLabel = styled(
				context,
				item.type === "reference" ? "reference" : "ingredient",
				name,
			);
			const qtyText = !context.hideIngredientQty ? textQty : "";
			const extras: string[] = [];
			if (prep && mode !== "shopping-list") {
				extras.push(mode === "mise-en-place" ? `— ${prep}` : `(${prep})`);
			}
			if (isOptional) {
				extras.push(
					`(${t.renderer.optional.toLocaleLowerCase(localeOf(context.lang))})`,
				);
			}
			return [
				textRow(
					mode === "inline" ? { ...context, textColumn: undefined } : context,
					label,
					styledLabel + parentSuffixMd,
					qtyText,
				),
				...extras,
			].join(" ");
		} else {
			const mdName = escapeMarkdownHtml(name);
			let md = item.type === "reference" ? `👉*${mdName}*` : `**${mdName}**`;
			md += escapeMarkdownHtml(parentSuffixMd);
			// plainQty already folds in bakersPercentage/bakersMathOnly and variable_entries,
			// same as the HTML branch above.
			if (!context.hideIngredientQty && textQty) {
				md += ` (${escapeMarkdownHtml(textQty)})`;
			}
			const mode = context.formatMode || "inline";
			if (prep && mode !== "shopping-list") {
				const mdPrep = escapeMarkdownHtml(prep);
				if (mode === "mise-en-place") md += ` — ${mdPrep}`;
				else md += ` (${mdPrep})`;
			}
			if (isOptional)
				md += ` (${t.renderer.optional.toLocaleLowerCase(localeOf(context.lang))})`;
			return md;
		}
	},

	cookware: (item, format, context) => {
		const t = getDictionary(context.lang);
		const registry = context.registry || {};
		const cookwareList = registry.cookware || {};
		const def = cookwareList[item.id];
		const baseName = def ? def.name : item.id || t.renderer.unknownCookware;
		const name = item.alias || baseName;
		const qty = getQty(item);
		const qtyVal = qty ? qty.value : null;

		if (format === "html") {
			const className = context.classes?.cookware || "cookware";
			const mode = context.formatMode || "inline";

			if (mode === "inline") {
				let html = `<span class="${className}" data-name="${escapeHtml(baseName)}"`;
				// "×2", as in the list of cookware, and nothing for one: needing
				// a pan already means having one.
				if (qtyVal !== null && String(qtyVal) !== "1") {
					html += tooltipCardAttrs(
						{
							title: name,
							rows: [{ label: t.renderer.quantity, value: `×${qtyVal}` }],
						},
						t.renderer.colon,
					);
				}
				html += `>${escapeHtml(name)}</span>`;
				return html;
			} else {
				let html = `<span class="${className}" data-name="${escapeHtml(baseName)}">${escapeHtml(name)}`;
				if (qtyVal !== null)
					html += ` <span class="quantity">${escapeHtml(String(qtyVal))}</span>`;
				html += `</span>`;
				return html;
			}
		} else if (format === "text") {
			const detail = qtyVal !== null ? String(qtyVal) : "";
			const mode = context.formatMode || "inline";
			return textRow(
				mode === "inline" ? { ...context, textColumn: undefined } : context,
				name,
				styled(context, "cookware", name),
				detail,
			);
		} else {
			let md = `*${escapeMarkdownHtml(name)}*`;
			if (qtyVal !== null) md += ` (${qtyVal})`;
			return md;
		}
	},

	timer: (item, format, context) => {
		// One writing of time in a page: the timer goes through formatDuration,
		// like the computed times; a refused timer keeps what was written.
		const shown = formatTimerDuration(
			item,
			context.lang,
			context.formatDuration,
		);
		const q = item.quantity ?? "";
		// A bare string quantity comes from a JSON compiled before 1.5.
		const dataValue = typeof q === "object" ? q.value : q;
		const isPassive = !!item.isPassive;
		const minutesAttr =
			typeof item.minutes === "number"
				? ` data-minutes="${escapeHtml(String(item.minutes))}"`
				: "";

		if (format === "html") {
			const t = getDictionary(context.lang);
			const passiveClassStr = isPassive ? " passive" : "";
			const className = (context.classes?.timer || "timer") + passiveClassStr;
			const iconKey = isPassive ? "hourglass" : "timer";
			const icon = context.icons?.[iconKey] ?? DEFAULT_ICONS.html[iconKey];
			const tooltipStr = isPassive
				? t.renderer.passiveTimeTooltip
				: t.renderer.activeTimeTooltip;
			// A proportional time also says what its duration follows.
			const ratioRows = relativeRow(item, context);
			const tip =
				ratioRows.length > 0
					? tooltipCardAttrs(
							{ title: tooltipStr, rows: ratioRows },
							t.renderer.colon,
						)
					: ` data-tooltip="${tooltipStr}"`;
			return `<span class="${className}"${tip} data-value="${escapeHtml(dataValue)}" data-unit="${escapeHtml(item.unit || "")}"${minutesAttr}>${iconed(icon, `<span class="timer-text">${escapeHtml(shown)}</span>`)}</span>`;
		} else if (format === "text") {
			return styled(context, "timer", shown);
		} else {
			const prefix =
				context.icons?.hourglass !== undefined
					? isPassive
						? context.icons.hourglass
						: (context.icons.timer ?? "")
					: isPassive
						? DEFAULT_ICONS.md.hourglass
						: DEFAULT_ICONS.md.timer;
			const suffix = isPassive
				? ` (${getDictionary(context.lang).renderer.passive})`
				: "";
			return `${prefix}${escapeMarkdownHtml(shown)}${suffix}`;
		}
	},

	temperature: (item, format, context) => {
		const termIcon =
			context.icons?.thermometer ??
			(format === "html"
				? DEFAULT_ICONS.html.thermometer
				: DEFAULT_ICONS.md.thermometer);
		const { value, original } = describeTemperature(
			item,
			context.lang,
			context.temperatureUnit,
		);
		// The note (`^{160°C}(fan)`, 1.5) is an instruction: always in the
		// sentence, on paper too, never only in a tooltip.
		const note = item.note ? String(item.note) : "";
		if (format === "text") {
			return styled(context, "timer", value) + noteSuffix(note, format);
		}
		if (format !== "html") {
			return `${termIcon}${escapeMarkdownHtml(value)}${noteSuffix(note, format)}`;
		}
		const className = context.classes?.temperature || "temp";
		// The data stay the temperature as written, for a stable machine
		// reading; `data-celsius` gives its canonical value (1.7).
		const celsius = item.text ? null : temperatureCelsius(item);
		const data = item.text
			? `data-semantic="${escapeHtml(item.text)}"`
			: `data-value="${escapeHtml((item.quantity || { value: "" }).value)}" data-unit="${escapeHtml(item.unit || "")}"${celsius ? ` data-celsius="${celsius.celsius}"` : ""}`;
		// Converted: a tooltip gives the temperature the recipe writes.
		const t = getDictionary(context.lang);
		const tip =
			original !== undefined
				? tooltipCardAttrs(
						{
							title: value,
							rows: [{ label: t.renderer.recipeTemperature, value: original }],
						},
						t.renderer.colon,
					)
				: "";
		return withNote(
			`<span class="${className}" ${data}${tip}>${iconed(termIcon, escapeHtml(value))}</span>`,
			note,
			context,
		);
	},

	// A target state (`={ribbon stage}`, 1.5): part of the sentence, marked
	// so the cook sees what to look for, its note (how to check) always shown.
	checkpoint: (item, format, context) => {
		const state = String(item.state ?? "");
		const note = item.note ? String(item.note) : "";
		const icon =
			context.icons?.checkpoint ??
			(format === "html"
				? DEFAULT_ICONS.html.checkpoint
				: DEFAULT_ICONS.md.checkpoint);
		if (format === "text") {
			return styled(context, "checkpoint", state) + noteSuffix(note, format);
		}
		if (format !== "html") {
			return `${icon}${escapeMarkdownHtml(state)}${noteSuffix(note, format)}`;
		}
		const className = context.classes?.checkpoint || "checkpoint";
		return withNote(
			`<span class="${className}" data-state="${escapeHtml(state)}">${iconed(icon, escapeHtml(state))}</span>`,
			note,
			context,
		);
	},

	reference: (item, format, context) => {
		const t = getDictionary(context.lang);
		const registry = context.registry || {};
		const ingredients = registry.ingredients || {};
		const def = ingredients[item.id];
		const name = def ? def.name : item.id || t.renderer.unknownReference;
		// The amount, with the quantities that could not be added to it.
		const amount = formatUsageQuantity(item, quantityContext(context));

		if (format === "html") {
			const caretIcon =
				context.icons?.caretRight ?? DEFAULT_ICONS.html.caretRight;
			const className = context.classes?.reference || "reference";
			const mode = context.formatMode || "inline";
			const refId = item.id || item.name;
			const refAttr = refId ? ` data-ref-id="${escapeHtml(refId)}"` : "";

			if (mode === "inline") {
				const tip = tooltipCardAttrs(
					{
						title: name,
						subtitle: t.renderer.intermediateIngredient,
						rows: [
							...(amount
								? [{ label: t.renderer.quantity, value: amount }]
								: []),
							...relativeRow(item, context),
						],
					},
					t.renderer.colon,
				);
				return `<span class="${className}"${refAttr}${tip}>${iconed(caretIcon, escapeHtml(name))}</span>`;
			}
			let html = `<span class="${className}"${refAttr}>${iconed(caretIcon, escapeHtml(name))}`;
			if (amount)
				html += ` <span class="quantity">${escapeHtml(amount)}</span>`;
			html += `</span>`;
			return html;
		} else if (format === "text") {
			const mode = context.formatMode || "inline";
			return textRow(
				mode === "inline" ? { ...context, textColumn: undefined } : context,
				name,
				styled(context, "reference", name),
				amount,
			);
		} else {
			let md = `👉*${escapeMarkdownHtml(name)}*`;
			if (amount) md += ` (${escapeMarkdownHtml(amount)})`;
			return md;
		}
	},

	declaration: (item, format, context) => {
		const name =
			(item.id && context.registry?.ingredients?.[item.id]?.name) ||
			item.name ||
			"";
		if (format === "html") {
			const arrowIcon =
				context.icons?.arrowRight ?? DEFAULT_ICONS.html.arrowRight;
			const className = `${context.classes?.declaration || "declaration"} declaration-badge declaration-block`;
			const declId = item.id || item.name;
			const declAttr = declId ? ` data-declares="${escapeHtml(declId)}"` : "";
			// The word joiner (U+2060) keeps the badge on the line of the word
			// before it: a line can't start with a lone "→ dough".
			return `&#8288;<span class="${className}"${declAttr}>${iconed(arrowIcon, escapeHtml(name))}</span>`;
		} else if (format === "text") {
			return `→ ${styled(context, "reference", name)}`;
		} else {
			const prefix = context.icons?.arrowRight ?? DEFAULT_ICONS.md.arrowRight;
			return `${prefix}${escapeMarkdownHtml(name)}`;
		}
	},

	comment: (item, format, context) => {
		const text = (item.value || "").trim();
		// Footnote collection is format-agnostic: any backend that initializes
		// `context._inlineComments` (see each backend's buildContext) gets footnotes
		// instead of inline comments, regardless of html/md. Only the reference
		// syntax differs between the two formats.
		if (context._inlineComments) {
			context._inlineComments.push(text);
			const index = context._inlineComments.length;
			const renderId = context._renderId || "note";
			if (format === "text") return styled(context, "dim", `[${index}]`);
			if (format === "html") {
				// The word joiner (U+2060) keeps "[1]" on the line of the word
				// it annotates, even after a space: a line never starts with it.
				return `&#8288;<sup class="footnote-ref"><a href="#${renderId}-${index}" id="ref-${renderId}-${index}">[${index}]</a></sup>`;
			}
			// GFM-style footnote reference; the definition itself is emitted at the
			// bottom of the document by the backend's renderFootnotes hook, once
			// every step has been rendered.
			return `[^${renderId}-${index}]`;
		}
		if (format === "html") {
			return `<span class="inline-comment">${escapeHtml(text)}</span>`;
		}
		if (format === "text") return styled(context, "dim", `(${text})`);
		return ` *${escapeMarkdownHtml(text)}*`;
	},

	alternative: (item, format, context) => {
		const t = getDictionary(context.lang);
		const registry = context.registry || {};
		const cookwareList = registry.cookware || {};
		const withKind = (opt: Record<string, unknown>) => ({
			...opt,
			type: opt.type || mentionKind(opt, context),
		});

		if (format === "html") {
			const mode = context.formatMode || "inline";
			if (mode === "inline") {
				const resolvedOpt = withKind(item.options[0]);

				// One row per other option, with its own quantity and preparation:
				// a substitute is rarely used in the same amount.
				const altRows: TooltipRow[] = item.options.slice(1).map((opt: any) => ({
					label: String(
						opt.alias ||
							opt.name ||
							opt.display ||
							registry.ingredients?.[opt.id]?.name ||
							cookwareList[opt.id]?.name ||
							opt.id ||
							"",
					),
					value: formatUsageQuantity(opt, quantityContext(context)),
					detail: opt.preparation || undefined,
				}));

				let html = formatElement(resolvedOpt, format, context);
				const tip = tooltipCardAttrs(
					{ title: t.renderer.alternatives, titleInText: true, rows: altRows },
					t.renderer.colon,
				);
				html += ` <span class="ingredient-alt-badge"${tip}>(${escapeHtml(t.renderer.alt)})</span>`;
				return html;
			} else {
				const separator = ` <span class="keyword">${escapeHtml(t.renderer.or)}</span> `;
				const joined = item.options
					.map((opt: any) => formatElement(withKind(opt), format, context))
					.join(separator);
				// Shopping-list/section-list <li> elements use a "flex row,
				// justify-content: space-between" layout that expects a single
				// child. A leaf ingredient/cookware item is naturally one <span>,
				// but joining several options produces multiple sibling <span>s —
				// wrap them in one container so the group still counts as a
				// single flex child.
				const groupClass = context.classes?.alternativeGroup || "alt-group";
				return `<span class="${groupClass}">${joined}</span>`;
			}
		} else {
			// Plain text says "or" in the reader's language; Markdown keeps its word.
			const separator = ` ${t.renderer.or} `;
			// The options of a list row share one line: no column between them.
			const optionContext =
				format === "text" ? { ...context, textColumn: undefined } : context;
			return item.options
				.map((opt: any) => formatElement(withKind(opt), format, optionContext))
				.join(separator);
		}
	},

	// "group" AST nodes render identically to "alternative" ones.
	// @remove-in: 2.0.0 [renderer-alternative-group-type]
	group: (item, format, context) => {
		return strategies.alternative!(item, format, context);
	},

	// A composite item in the shopping list is a parent ingredient; reuse the
	// ingredient formatter rather than duplicating its display logic.
	composite: (item, format, context) => {
		return strategies.ingredient!(
			{ ...item, type: "ingredient" },
			format,
			context,
		);
	},

	text: (item, format) => {
		const text = item.value || "";
		if (format === "text") return text;
		return format === "html" ? escapeHtml(text) : escapeMarkdownHtml(text);
	},
};

/**
 * Ingredient or cookware, for a mention that carries no `type`: read from
 * where it was found (`context.section`), else guessed from the registry.
 */
function mentionKind(
	mention: object,
	context: RenderContext,
): "ingredient" | "cookware" {
	if (context.section)
		return tokenKind(mention as StepToken, context.section) === "cookware"
			? "cookware"
			: "ingredient";
	// The registry is wrong when an ingredient and a piece of cookware share
	// an id (`@pan{1}` and `#pan`); from 2.0 every mention carries its `type`.
	// @remove-in: 2.0.0 [json-mention-without-type]
	const id = (mention as { id?: string }).id;
	return id && context.registry?.cookware?.[id] ? "cookware" : "ingredient";
}

/**
 * Entry point to format an AST element as HTML, Markdown or plain text.
 *
 * `element` is typed `unknown` rather than a union because call sites pass
 * genuinely heterogeneous shapes (a `Usage`, a `StepToken`, an aggregated
 * shopping-list record, an ad-hoc alternative/composite group) with no
 * common index signature. The strategy table's `.type`-keyed dispatch below
 * is not a real discriminated union — that would require reworking
 * `Usage.type` across the kitchen package.
 */
export function formatElement(
	element: unknown,
	format: ElementFormat,
	context: RenderContext = {},
): string {
	if (element === null || element === undefined) return "";
	if (typeof element === "string") {
		if (format === "text") return element;
		return format === "html"
			? escapeHtml(element)
			: escapeMarkdownHtml(element);
	}

	const el = element as Record<string, unknown>;

	const type = (el.type as string) || "";

	// A mention without `type` is an ingredient or a piece of cookware.
	if (!type && el.id) {
		const inferredType = mentionKind(el, context);
		return strategies[inferredType]!(
			{ ...el, type: inferredType },
			format,
			context,
		);
	}

	const strategy = strategies[type];
	if (strategy) {
		return strategy(el, format, context);
	}

	if (format === "text") return String(el.value || "");
	return format === "html"
		? escapeHtml(String(el.value || ""))
		: escapeMarkdownHtml(String(el.value || ""));
}
