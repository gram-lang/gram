import { type Hover, MarkupKind } from "vscode-languageserver";
import { collectTemperatures } from "@gram-lang/modules/lint";
import type { DocumentState } from "../document-state";
import { recipeLang } from "../utils/ratios";
import {
	convertibleTemperature,
	formatTemperatureForDisplay,
} from "../utils/temperatures";

/**
 * Hover on a `^temperature`: the temperature as written, then in the other
 * scale as the views show it (`^{180°C}` → `356 °F`, `^{350-375°F}` →
 * `176,7–190,6 °C`, in the recipe's language), whatever unit the views are
 * set to. A temperature in words, or without a known unit, gets no hover:
 * a diagnostic already says what is wrong. Since 1.7.0.
 */
export function provideTemperatureHover(
	state: DocumentState,
	offset: number,
): Hover | null {
	if (!state.ast) return null;
	const temp = collectTemperatures(state.ast).find(
		(t) => t.loc && t.loc.start <= offset && offset < t.loc.end,
	);
	if (!temp?.loc) return null;
	const conv = convertibleTemperature(temp);
	if (!conv) return null;
	const written = state.text.slice(temp.loc.start, temp.loc.end);
	const converted = formatTemperatureForDisplay(
		conv,
		conv.oppositeScale,
		recipeLang(state),
	);
	return {
		contents: {
			kind: MarkupKind.Markdown,
			value: `**\`${written}\`** → ${converted}`,
		},
	};
}
