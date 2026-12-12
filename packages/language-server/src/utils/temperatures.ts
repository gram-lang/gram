import {
	type TemperatureScale,
	convertTemperature,
	normalizeTemperatureUnit,
	roundTemperature,
} from "@gram-lang/kitchen";
import type { QuantityValueAST, TemperatureAST } from "@gram-lang/parser";
import { formatTemperature } from "@gram-lang/renderer";
import { skipFormat } from "./position";

/**
 * Where the braces of a temperature are (`^oven{180°C}(fan)`), as offsets in
 * `text`: the `{`, and the first `}` after it, never a later one, since a
 * note glued to the brace (`^{180°C}(mode } spécial)`) may hold one and a
 * quantity cannot. Without a `}`, `close` is the last character of the
 * temperature. `null` without a `{`.
 */
export function temperatureBraceSpan(
	text: string,
	temp: TemperatureAST,
): { open: number; close: number } | null {
	if (!temp.loc) return null;
	const nameStart = skipFormat(text, temp.loc.start + 1);
	const bodyStart = temp.name
		? nameStart + temp.name.length
		: temp.loc.start + 1;
	const body = text.slice(bodyStart, temp.loc.end);
	const open = body.indexOf("{");
	if (open < 0) return null;
	const close = body.indexOf("}", open + 1);
	return {
		open: bodyStart + open,
		close: bodyStart + (close >= 0 ? close : body.length - 1),
	};
}

/** A temperature Gram can convert: a finite number and a known unit. */
export interface ConvertibleTemperature {
	sourceScale: TemperatureScale;
	oppositeScale: TemperatureScale;
	/** The temperature as the compiler gives it, for the renderer's helpers. */
	compiledShape: { quantity: QuantityValueAST; unit: TemperatureScale };
}

/** `temp` when Gram can convert it, else `null` (words, no or an unknown unit). */
export function convertibleTemperature(
	temp: TemperatureAST,
): ConvertibleTemperature | null {
	if (temp.text || !temp.value || !Number.isFinite(temp.value.value))
		return null;
	const sourceScale = normalizeTemperatureUnit(temp.unit);
	if (!sourceScale) return null;
	return {
		sourceScale,
		oppositeScale: sourceScale === "°C" ? "°F" : "°C",
		compiledShape: { quantity: temp.value, unit: sourceScale },
	};
}

/** The temperature in `target` as the views show it (`176,7 °C`, `176.7–190.6 °C`). */
export function formatTemperatureForDisplay(
	conv: ConvertibleTemperature,
	target: TemperatureScale,
	lang?: string,
): string {
	return formatTemperature(conv.compiledShape, lang, {
		unit: target === "°C" ? "celsius" : "fahrenheit",
	});
}

/** The values of a temperature converted to `target`, rounded to 0.1. */
function convertedValues(
	conv: ConvertibleTemperature,
	target: TemperatureScale,
): number[] {
	const q = conv.compiledShape.quantity;
	const written = q.type === "range" ? [q.range.min, q.range.max] : [q.value];
	return written.map((v) =>
		roundTemperature(convertTemperature(v, conv.sourceScale, target), 1),
	);
}

/**
 * The inside of the braces of the temperature converted to `target`, in the
 * canonical `.gram` writing (`176.7°C`, `356°F`, `176.7-190.6°C`): a decimal
 * point, an ASCII hyphen for a range, no space before `°`. A value below
 * zero keeps its sign glued (`-17.8°C`), and a range with one is spaced
 * (`-20 - -18°C`) so its separator reads apart from the signs. `null` when a
 * value is not finite.
 */
export function formatTemperatureForSource(
	conv: ConvertibleTemperature,
	target: TemperatureScale,
): string | null {
	const values = convertedValues(conv, target);
	if (values.some((v) => !Number.isFinite(v))) return null;
	const separator = values.some((v) => v < 0) ? " - " : "-";
	return `${values.map(String).join(separator)}${target}`;
}
