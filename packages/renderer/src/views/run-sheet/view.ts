import type { Format, SurfaceOptions, ViewDefinition } from "../../contract";
import type { ViewInput } from "../../prepare-views";
import type { RenderableCompilationResult } from "../../types";
import type { RunSheet } from "@gram-lang/scheduler";
import type { RunSheetRenderOptions } from "./model";
import { runSheetToHTML } from "./html";
import { runSheetToMarkdown } from "./markdown";
import { runSheetToPrintHTML } from "./print";
import { runSheetToText } from "./text";

type Writer = (
	sheet: RunSheet,
	data: RenderableCompilationResult,
	options: RunSheetRenderOptions,
) => string;

const WRITERS: Record<Format, Writer> = {
	html: runSheetToHTML,
	markdown: runSheetToMarkdown,
	text: runSheetToText,
	print: runSheetToPrintHTML,
};

/**
 * The options of the run sheet that follow the view settings of `input`
 * (comments, clock, temperature unit): shared by the view and by any surface
 * that describes the run sheet itself (the `.ics` export of `gram plan`), so
 * both follow the same settings. Since 1.7.0.
 */
export function runSheetOptionsOf(input: ViewInput): RunSheetRenderOptions {
	return {
		comments: input.settings.comments,
		hourCycle: input.hourCycle,
		temperatureUnit: input.settings.temperatureUnit,
	};
}

/** The run sheet: the days, the visits to the kitchen, what to take out and what to do. */
export const runSheetView = {
	id: "runSheet",
	kind: "renderer",
	formats: ["html", "markdown", "text", "print"],
	honors: ["miseEnPlace", "rests", "comments", "clock", "temperatureUnit"],
	needs: ["runSheet"],
	render(input: ViewInput, format: Format, surface: SurfaceOptions = {}) {
		const write = WRITERS[format];
		if (!write) {
			throw new RangeError(`The run sheet view has no "${format}" format.`);
		}
		const sheet = input.runSheet;
		if (!sheet) return null;
		const lang = surface.lang ?? input.lang;
		return write(sheet, input.recipe, {
			...runSheetOptionsOf(input),
			...(lang !== undefined && { lang }),
			...(surface.formatDuration && { formatDuration: surface.formatDuration }),
		});
	},
} as const satisfies ViewDefinition;
