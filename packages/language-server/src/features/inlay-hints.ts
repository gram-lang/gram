import { type InlayHint, InlayHintKind, Position } from "vscode-languageserver";
import {
	type MiseEnPlaceMode,
	type RestChoice,
	type TemperatureScale,
	scheduleTimes,
} from "@gram-lang/kitchen";
import { collectTemperatures } from "@gram-lang/modules/lint";
import { getDictionary } from "@gram-lang/i18n";
import { type TemperatureUnit, formatDuration } from "@gram-lang/renderer";
import type { DocumentState } from "../document-state";
import { offsetToPosition } from "../utils/position";
import { compiledRatios, recipeLang } from "../utils/ratios";
import {
	convertibleTemperature,
	formatTemperatureForDisplay,
} from "../utils/temperatures";

/**
 * The inlay hints of a recipe: its total time after the title, what each
 * ratio came to, and, when `temperatureUnit` asks for a unit, each
 * temperature written in the other one (`^{350°F}` → `= 176,7 °C`).
 */
export function provideInlayHints(
	state: DocumentState,
	schedule?: MiseEnPlaceMode,
	rests?: RestChoice,
	temperatureUnit?: TemperatureUnit,
): InlayHint[] {
	if (!state.ast) return [];
	return [
		...timeAndRatioHints(state, schedule, rests),
		...temperatureHints(state, temperatureUnit),
	];
}

const TARGET_SCALE: Partial<Record<TemperatureUnit, TemperatureScale>> = {
	celsius: "°C",
	fahrenheit: "°F",
};

/**
 * A temperature in the unit the reader asked for (1.7), after its note:
 * nothing as written (`source`, the default), nothing on a temperature
 * already in that unit, so a recipe in the reader's unit stays bare. Needs
 * no compiled metrics, only the AST.
 */
function temperatureHints(
	state: DocumentState,
	temperatureUnit?: TemperatureUnit,
): InlayHint[] {
	const target = temperatureUnit ? TARGET_SCALE[temperatureUnit] : undefined;
	if (!state.ast || !target) return [];
	const lang = recipeLang(state);
	const hints: InlayHint[] = [];
	for (const temp of collectTemperatures(state.ast)) {
		const conv = convertibleTemperature(temp);
		if (!conv || !temp.loc || conv.sourceScale === target) continue;
		hints.push({
			position: offsetToPosition(state.lineStarts, temp.loc.end),
			label: `= ${formatTemperatureForDisplay(conv, target, lang)}`,
			kind: InlayHintKind.Type,
			paddingLeft: true,
		});
	}
	return hints;
}

function timeAndRatioHints(
	state: DocumentState,
	schedule?: MiseEnPlaceMode,
	rests?: RestChoice,
): InlayHint[] {
	const hints: InlayHint[] = [];
	if (!state.compilation?.metrics) return hints;

	// The total follows the chosen timeline (`gram.miseEnPlace`, `gram.rests`).
	const { totalTime } = scheduleTimes(state.compilation, schedule, rests);

	let titleLine = 0;
	let titleChar = 0;
	const lines = state.text.split("\n");
	for (let i = 0; i < lines.length; i++) {
		if (lines[i]!.toLowerCase().startsWith("title:")) {
			titleLine = i;
			titleChar = lines[i]!.length;
			break;
		}
	}

	if (totalTime > 0) {
		// The words and the duration of the views, in the recipe's language.
		const meta = state.compilation.meta?.language;
		const lang = typeof meta === "string" ? meta : undefined;
		const t = getDictionary(lang).renderer;
		hints.push({
			position: Position.create(titleLine, titleChar),
			label: `  ${t.totalTime}${t.colon}${formatDuration(totalTime, lang)}`,
			kind: InlayHintKind.Type,
			paddingLeft: true,
		});
	}

	// What each resolved ratio came to, right after its braces: `= 2.5`,
	// `= 45 min`.
	for (const { spec, resolved } of compiledRatios(state)) {
		if (!resolved || !spec.loc) continue;
		const close = state.text.indexOf("}", spec.loc.end);
		if (close < 0) continue;
		hints.push({
			position: offsetToPosition(state.lineStarts, close + 1),
			label: `= ${resolved}`,
			kind: InlayHintKind.Type,
			paddingLeft: true,
		});
	}

	return hints;
}
