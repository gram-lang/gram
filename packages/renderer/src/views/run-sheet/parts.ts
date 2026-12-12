import {
	getDictionary,
	mergeTerms,
	normalizeUnit,
	type Term,
} from "@gram-lang/i18n";
import { isRefusedSum, type StepToken, termsOfUsage } from "@gram-lang/kitchen";
import {
	formatUsageQuantity,
	isScaled,
	type QuantityContext,
} from "../../shared/quantity";
import { formatElement } from "../../shared/element";
import { stripTooltips } from "../../shared/tooltip-card";
import { showsComments } from "../../shared/comments";
import type {
	CommentsMode,
	RenderableCompilationResult,
	RenderContext,
	TemperatureUnit,
} from "../../types";
import {
	escapeHtml,
	escapeMarkdownHtml,
	formatDecimalToFraction,
	formatGrams,
	isWrittenInMetricMass,
	joinStepTokens,
	nobr,
	roundGrams,
} from "../../shared/utils";

/** A reference id and an intermediate's name are the same thing written two ways. */
const normalize = (value: string) =>
	value
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

/**
 * The section that makes each intermediate (`->&dough`): the one that declares
 * it as a whole, else the one holding the step that declares it.
 */
export function intermediateMakers(
	data: RenderableCompilationResult,
): Map<string, number> {
	const makers = new Map<string, number>();
	(data.sections ?? []).forEach((section, index) => {
		if (section.intermediate_preparation) {
			makers.set(normalize(section.intermediate_preparation), index);
		}
		for (const step of section.steps) {
			if (step.type !== "step") continue;
			for (const token of step.content) {
				if (
					typeof token === "object" &&
					token !== null &&
					"type" in token &&
					token.type === "declaration"
				) {
					makers.set(normalize(token.id), index);
				}
			}
		}
	});
	return makers;
}

/** One thing to take out before a visit. */
export interface KitItem {
	kind: "ingredient" | "prepared" | "cookware";
	/** Plain text: each output escapes it its own way. */
	name: string;
	/** "90 g", the sum over the visit. */
	quantity?: string;
	/** What the sum is made of, "60 + 30", when more than one section needs it. */
	detail?: string;
	/** "260 g": the weight of an ingredient written in another unit, when the mass standardization gave one. */
	mass?: string;
	/** "made Thursday", "in stock", the "24cm" of a tin. */
	note?: string;
}

export interface VisitKitOptions {
	lang?: string;
	/**
	 * What to say of an intermediate that an earlier visit makes: "made
	 * Thursday". `maker` is the section that produces it. Without an answer the
	 * preparation is listed with no note.
	 */
	madeBefore?: (intermediate: string, maker: number) => string | undefined;
}

const sortedSections = (sections: Iterable<number>) =>
	[...new Set(sections)].sort((a, b) => a - b);

type UsageRecord = Record<string, unknown>;

/** The options of a group (`@butter|@oil`, `#pan|#skillet`), none for one item. */
const groupOptions = (usage: UsageRecord): UsageRecord[] =>
	usage.type === "alternative" && Array.isArray(usage.options)
		? (usage.options as UsageRecord[])
		: [];

/** A group named by its options as the recipe view says it: "pan or skillet". */
const joinOptions = (names: string[], lang?: string) =>
	names.join(` ${getDictionary(lang).renderer.or} `);

/** An item's name from the registry, else as written. */
const itemName = (
	usage: UsageRecord,
	entries: Record<string, { name?: string }> | undefined,
) => {
	const id = String(usage.id ?? "");
	return entries?.[id]?.name ?? id;
};

/**
 * The raw ingredients the given sections use, the same one asked twice summed
 * with the detail of the sum. A preparation (`&dough`) is not an ingredient
 * here: `kitPrepared` lists it.
 */
export function kitIngredients(
	data: RenderableCompilationResult,
	sections: number[],
	options: { lang?: string } = {},
): KitItem[] {
	const t = getDictionary(options.lang).renderer;
	const registry = data.registry;
	const ctx = { lang: options.lang, scaled: isScaled(data.scaleFactor) };
	interface Line {
		id: string;
		/** A group's name, "butter or oil": a group is not summed. */
		name?: string;
		/** Each occurrence that adds up: its terms, its weight when it has one. */
		occurrences: { usage: Record<string, unknown>; terms: Term[] }[];
		masses: number[];
		/** An amount that does not add up (a text, a sum Gram refused). */
		text?: string;
	}
	const lines: Line[] = [];
	const byId = new Map<string, Line>();
	for (const index of sortedSections(sections)) {
		const section = data.sections?.[index];
		if (!section) continue;
		for (const usage of section.ingredients as unknown as Record<
			string,
			unknown
		>[]) {
			if (usage.type === "reference") continue;
			const choices = groupOptions(usage);
			if (choices.length > 0) {
				// The amount of each option: "10 g" once when they agree.
				const amounts = [
					...new Set(
						choices.map((o) => formatUsageQuantity(o, ctx)).filter(Boolean),
					),
				];
				lines.push({
					id: String(usage.id ?? ""),
					name: joinOptions(
						choices.map((o) => itemName(o, registry?.ingredients)),
						options.lang,
					),
					occurrences: [],
					masses: [],
					...(amounts.length > 0 && {
						text: joinOptions(amounts, options.lang),
					}),
				});
				continue;
			}
			const id = String(usage.id ?? "");
			const terms = isRefusedSum(usage) ? [] : termsOfUsage(usage);
			if (terms.length > 0) {
				let line = byId.get(id);
				if (!line) {
					line = { id, occurrences: [], masses: [] };
					byId.set(id, line);
					lines.push(line);
				}
				line.occurrences.push({ usage, terms });
				if (
					typeof usage.normalizedMass === "number" &&
					usage.normalizedMass > 0
				) {
					line.masses.push(usage.normalizedMass);
				}
			} else {
				const text = formatUsageQuantity(usage, ctx);
				lines.push({
					id,
					occurrences: [],
					masses: [],
					...(text !== "" && { text }),
				});
			}
		}
	}
	return lines.map((line) => {
		const entry = registry?.ingredients?.[line.id];
		const name = line.name ?? entry?.name ?? line.id;
		const { occurrences } = line;
		const all = occurrences.flatMap((o) => o.terms);
		const hasTerms = all.length > 0;
		const quantity = hasTerms
			? formatUsageQuantity({ terms: mergeTerms(all, "unit") }, ctx)
			: line.text;
		const many = occurrences.length > 1;
		// A weight is told when every part of the line has one and the quantity
		// is not already a weight: it is what the mise en place is weighed on.
		const mass =
			hasTerms &&
			line.masses.length === occurrences.length &&
			!occurrences.every((o) => isWrittenInMetricMass(o.usage, options.lang))
				? roundGrams(line.masses.reduce((sum, n) => sum + n, 0))
				: undefined;
		return {
			kind: "ingredient",
			name,
			...(quantity !== undefined && { quantity }),
			...(mass !== undefined &&
				mass > 0 && { mass: formatGrams(mass, options.lang) }),
			...(many && { detail: sumDetail(occurrences, ctx) }),
			...(entry?.is_module_synthetic && { note: t.runSheetInStock }),
		};
	});
}

/**
 * What a sum over several sections is made of: "60 + 30" when every part is
 * one amount of one unit (the unit is said once, by the total), each amount
 * in full otherwise ("1 cup + 2 tbsp").
 */
function sumDetail(
	occurrences: { usage: Record<string, unknown>; terms: Term[] }[],
	ctx: QuantityContext,
): string {
	const [first] = occurrences;
	const unit = normalizeUnit(first?.terms[0]?.unit, ctx.lang);
	const oneUnit = occurrences.every(
		(o) =>
			o.terms.length === 1 &&
			!o.terms[0]?.minus &&
			normalizeUnit(o.terms[0]?.unit, ctx.lang) === unit,
	);
	return occurrences
		.map((o) => {
			const text = formatUsageQuantity(o.usage, ctx);
			const suffix = ` ${o.terms[0]?.unit ?? ""}`;
			return oneUnit && suffix !== " " && text.endsWith(suffix)
				? text.slice(0, -suffix.length)
				: text;
		})
		.join(" + ");
}

/**
 * The preparations the given sections use, each once: an intermediate made by
 * another section (named by the section that makes it) or a base kept in stock.
 * One that a section in `present` makes is left out: it is not taken from
 * anywhere.
 */
export function kitPrepared(
	data: RenderableCompilationResult,
	sections: number[],
	options: VisitKitOptions & { present?: Iterable<number> } = {},
): KitItem[] {
	const t = getDictionary(options.lang).renderer;
	const registry = data.registry;
	const makers = intermediateMakers(data);
	const present = new Set(options.present ?? sections);
	const seen = new Set<string>();
	const prepared: KitItem[] = [];
	for (const index of sortedSections(sections)) {
		const section = data.sections?.[index];
		if (!section) continue;
		for (const usage of section.ingredients as unknown as Record<
			string,
			unknown
		>[]) {
			if (usage.type !== "reference") continue;
			const id = String(usage.id ?? "");
			const maker = makers.get(normalize(id));
			const entry = registry?.ingredients?.[id];
			if (maker === undefined && entry?.is_module_synthetic) {
				// A base kept in stock: nothing makes it in this recipe.
				if (seen.has(id)) continue;
				seen.add(id);
				prepared.push({
					kind: "prepared",
					name: String(usage.name ?? entry.name ?? id),
					note: t.runSheetInStock,
				});
				continue;
			}
			if (maker === undefined || present.has(maker)) continue;
			if (seen.has(id)) continue;
			seen.add(id);
			const title =
				data.sections?.[maker]?.title ||
				String(usage.name ?? registry?.ingredients?.[id]?.name ?? id);
			const note = options.madeBefore?.(id, maker);
			prepared.push({
				kind: "prepared",
				name: title,
				...(note !== undefined && { note }),
			});
		}
	}
	return prepared;
}

/**
 * The cookware the given sections use. The same tin asked by two sections is
 * one tin used twice, not two: the most that is asked at once is what to take
 * out. A tin written with another size, "(24cm)", is another tin.
 */
export function kitCookware(
	data: RenderableCompilationResult,
	sections: number[],
	options: { lang?: string } = {},
): KitItem[] {
	interface Line {
		name: string;
		preparation: string;
		quantity?: number;
	}
	const entries = data.registry?.cookware;
	const lines = new Map<string, Line>();
	for (const index of sortedSections(sections)) {
		for (const usage of (data.sections?.[index]?.cookware ??
			[]) as unknown as UsageRecord[]) {
			// A group is one tool, whichever is taken: named by its options, its
			// count the most any of them asks.
			const choices = groupOptions(usage);
			const items = choices.length > 0 ? choices : [usage];
			const name = joinOptions(
				items.map((item) => itemName(item, entries)),
				options.lang,
			);
			const preparation = String(usage.preparation ?? "").trim();
			const key = `${items.map((item) => item.id).join("|")}|${preparation}`;
			let line = lines.get(key);
			if (!line) {
				line = { name, preparation };
				lines.set(key, line);
			}
			for (const { qty } of items) {
				if (typeof qty === "number" && qty > (line.quantity ?? 0)) {
					line.quantity = qty;
				}
			}
		}
	}
	return [...lines.values()].map((line) => ({
		kind: "cookware",
		name: line.name,
		...(line.quantity !== undefined && {
			quantity: `×${formatDecimalToFraction(line.quantity)}`,
		}),
		...(line.preparation && { note: line.preparation }),
	}));
}

/**
 * What to take out for a visit, from the sections that have work in it:
 * the ingredients (the same one asked by two sections is summed, with the
 * detail of the sum), then the preparations an earlier visit made (named by
 * the section that makes them), then the cookware, without duplicates.
 *
 * An intermediate made inside the visit is not listed: it is not taken from
 * anywhere. An ingredient standing for a `--stock`ed import is marked "in
 * stock". Everything is read from the compiled recipe: nothing is invented.
 */
export function visitKit(
	data: RenderableCompilationResult,
	sections: number[],
	options: VisitKitOptions = {},
): KitItem[] {
	return [
		...kitIngredients(data, sections, options),
		...kitPrepared(data, sections, { ...options, present: sections }),
		...kitCookware(data, sections, options),
	];
}

/** What one section asks for in a visit: where to read it in the recipe. */
export interface SectionProgram {
	section: number;
	title: string;
	/** The file an imported section comes from, "biscuit-pistache.gram". */
	origin?: string;
	/** First and last step number the visit covers, as the recipe view numbers them. */
	from: number;
	to: number;
}

const baseName = (uri: string) => uri.split(/[\\/]/).pop() || uri;

/**
 * The programme of a section for a visit: its title and the range of steps
 * the visit covers, from the first to the last, numbered as the recipe view
 * numbers them (comments excluded). An imported section carries the name of
 * its file.
 *
 * `stepIndexes` are indexes in the section's `steps`, comments included.
 */
export function sectionProgram(
	data: RenderableCompilationResult,
	section: number,
	stepIndexes: number[],
	options: { lang?: string } = {},
): SectionProgram | undefined {
	const t = getDictionary(options.lang).renderer;
	const source = data.sections?.[section];
	if (!source) return undefined;
	const numbering = new Map<number, number>();
	let n = 0;
	source.steps.forEach((s, i) => {
		if (s.type === "step") numbering.set(i, ++n);
	});
	const numbers = [...new Set(stepIndexes)]
		.filter((i) => numbering.has(i))
		.sort((a, b) => a - b)
		.map((i) => numbering.get(i)!);
	if (numbers.length === 0) return undefined;
	return {
		section,
		title: source.title || t.runSheetUnnamedSection,
		...(source.module && { origin: baseName(source.module.uri) }),
		from: numbers[0]!,
		to: numbers.at(-1)!,
	};
}

/** One line of a section's steps in a visit: a step as the recipe numbers it, or a standalone note. */
export interface ProgramStep {
	/** The number the recipe view gives the step; absent for a note. */
	number?: number;
	/** The explicit action of the step (`[Mix]`), when it has one. */
	action?: string;
	/** True for a standalone comment: shown, never numbered. */
	comment?: boolean;
	/** The tokens as HTML: no icons, nothing that a printed sheet cannot show. */
	html: string;
	/** The same line as Markdown, without the action. */
	md: string;
	/** The same line as plain text, without the action. */
	text: string;
}

const entities: Record<string, string> = {
	"&amp;": "&",
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&#039;": "'",
};

/**
 * The text of an HTML fragment this renderer wrote: tags dropped, entities
 * back, spaces folded, but the non-breaking ones kept (`10 min`).
 */
const htmlToText = (html: string) =>
	html
		.replace(/<[^>]*>/g, "")
		.replace(/&(?:amp|lt|gt|quot|#039);/g, (m) => entities[m] ?? m)
		.replace(/[^\S\u00A0]+/g, " ")
		.replace(/[^\S\u00A0]+([.,!?:;)])/g, "$1")
		.trim();

/**
 * The steps a section does in a visit, written out: for the run sheet, which
 * is read on paper. Each step is as the recipe view numbers it (comments
 * excluded) and says the same thing; only the icons are left out, since a
 * printed sheet has no use for them.
 *
 * A standalone comment goes with the step that follows it, so a note that
 * warns about a step is read in the visit where the step is done; one at the
 * very end goes with the step before it.
 *
 * `stepIndexes` are indexes in the section's `steps`, comments included.
 */
export function sectionSteps(
	data: RenderableCompilationResult,
	section: number,
	stepIndexes: number[],
	options: {
		lang?: string;
		comments?: CommentsMode;
		/** The caller's duration format, for the timers of the steps. */
		formatDuration?: (minutes: number) => string;
		/** The unit the temperatures are shown in. Since 1.7.0. */
		temperatureUnit?: TemperatureUnit;
	} = {},
): ProgramStep[] {
	const source = data.sections?.[section];
	if (!source) return [];
	const wanted = new Set(stepIndexes);
	const withComments = showsComments(options.comments);
	const context: RenderContext = {
		lang: options.lang,
		registry: data.registry,
		section: source,
		formatDuration: options.formatDuration,
		temperatureUnit: options.temperatureUnit,
		hideIngredientQty: true,
		icons: {
			timer: "",
			hourglass: "",
			thermometer: "",
			caretRight: "",
			arrowRight: "",
			arrowElbowDownRight: "",
		},
	};
	const out: ProgramStep[] = [];
	let pending: ProgramStep[] = [];
	let number = 0;
	let lastWasKept = false;
	source.steps.forEach((item, index) => {
		if (item.type === "comment") {
			const value = String(item.value ?? "").trim();
			if (!value || !withComments) return;
			const note: ProgramStep = {
				comment: true,
				html: escapeHtml(value),
				md: escapeMarkdownHtml(value),
				text: value,
			};
			// A note after the last kept step and before the next one waits for it.
			pending.push(note);
			return;
		}
		number++;
		if (!wanted.has(index)) {
			pending = [];
			lastWasKept = false;
			return;
		}
		out.push(...pending);
		pending = [];
		lastWasKept = true;
		// The intermediate a step ends with ("->&dough") is not told here: the
		// recipe says it, and a worksheet only needs what to do.
		const tokens = (item.content ?? []).filter(
			(c) =>
				!(typeof c === "object" && c.type === "declaration") &&
				(withComments || !(typeof c === "object" && c.type === "comment")),
		);
		const isComment = (c: unknown): c is { value?: string } =>
			!!c &&
			typeof c === "object" &&
			(c as { type?: string }).type === "comment";
		const spaceable = (c: unknown) =>
			!!c && typeof c === "object" && !isComment(c);
		// A comment at the end of a line is an aside, set apart in the sentence:
		// the recipe views make a footnote of it, a worksheet has no room for one.
		const aside = (c: { value?: string }) => (c.value ?? "").trim();
		const renderHtml = (c: StepToken) =>
			isComment(c)
				? ` <span class="inline-comment">(${escapeHtml(aside(c))})</span>`
				: formatElement(c, "html", context);
		const renderMd = (c: StepToken) =>
			isComment(c)
				? ` *(${escapeMarkdownHtml(aside(c))})*`
				: formatElement(c, "md", context);
		// No tooltips either: a printed sheet cannot show them, and a screen has no use for them here.
		const html = stripTooltips(
			joinStepTokens(tokens, renderHtml, spaceable, nobr),
		);
		const md = joinStepTokens(tokens, renderMd, spaceable);
		out.push({
			number,
			...(item.action && { action: item.action }),
			html: html.trim(),
			md: md.trim(),
			text: htmlToText(html),
		});
	});
	// What is left after the last step: it follows that step into the visit.
	if (lastWasKept) out.push(...pending);
	return out;
}
