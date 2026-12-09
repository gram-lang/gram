/**
 * Pure Celsius / Fahrenheit conversions: the one source of truth shared by
 * the compiler (`ProcessedTemperature.celsius`), the analyzer (diffs), the
 * renderer (display) and the language server (hover, refactors, hints).
 *
 * Conversions never round; rounding is always explicit, through
 * `roundTemperature`. Since 1.7.0.
 */

/** A temperature scale Gram reads. Since 1.7.0. */
export type TemperatureScale = "°C" | "°F";

/** Bounds of a temperature range, in the order they were written. */
export interface TemperatureRange {
	min: number;
	max: number;
}

/**
 * Accepts the unit with or without the leading degree sign,
 * case-insensitively, and normalizes it to `°C`/`°F`.
 */
const TEMPERATURE_UNIT_PATTERN = /^°?([cf])$/i;

/**
 * The canonical scale of a written unit (`c`, `°f`, `F`...), or `null` when
 * it is neither Celsius nor Fahrenheit. Since 1.7.0.
 */
export function normalizeTemperatureUnit(
	unit: string | null | undefined,
): TemperatureScale | null {
	if (typeof unit !== "string") return null;
	const letter = TEMPERATURE_UNIT_PATTERN.exec(unit.trim())?.[1];
	if (!letter) return null;
	return letter.toUpperCase() === "C" ? "°C" : "°F";
}

/** `(f - 32) × 5 / 9`, not rounded. Since 1.7.0. */
export function fahrenheitToCelsius(f: number): number {
	return ((f - 32) * 5) / 9;
}

/** `c × 9 / 5 + 32`, not rounded. Since 1.7.0. */
export function celsiusToFahrenheit(c: number): number {
	return (c * 9) / 5 + 32;
}

/** Converts between scales, not rounded; identity when `from === to`. Since 1.7.0. */
export function convertTemperature(
	value: number,
	from: TemperatureScale,
	to: TemperatureScale,
): number {
	if (from === to) return value;
	return to === "°C" ? fahrenheitToCelsius(value) : celsiusToFahrenheit(value);
}

/**
 * Rounds to `decimals` places, halves away from zero, symmetric:
 * `sign(v) × round(|v| × 10^d) / 10^d`, then `-0 → 0`. The same rule as
 * Rust's `f64::round`, written down for ports in `conformance/README.md`.
 * Since 1.7.0.
 */
export function roundTemperature(value: number, decimals: number): number {
	const factor = 10 ** decimals;
	const rounded =
		(Math.sign(value) * Math.round(Math.abs(value) * factor)) / factor;
	return rounded === 0 ? 0 : rounded;
}

/** Decimals of the canonical Celsius value in the compiled JSON. */
const CANONICAL_DECIMALS = 2;

/**
 * The canonical Celsius value of a written temperature, rounded to 0.01 °C:
 * the one function that produces `ProcessedTemperature.celsius`. `null` when
 * the unit is neither Celsius nor Fahrenheit, or when the value or the
 * result is not finite. Since 1.7.0.
 */
export function toCelsius(
	value: number,
	unit: string | null | undefined,
): number | null {
	const scale = normalizeTemperatureUnit(unit);
	if (!scale || typeof value !== "number" || !Number.isFinite(value))
		return null;
	const celsius = roundTemperature(
		convertTemperature(value, scale, "°C"),
		CANONICAL_DECIMALS,
	);
	return Number.isFinite(celsius) ? celsius : null;
}

/** The fields of a compiled temperature `temperatureCelsius` reads. */
export interface TemperatureLike {
	quantity?: unknown;
	unit?: string | null;
	celsius?: number;
	celsiusRange?: TemperatureRange;
}

function isQuantity(
	value: unknown,
): value is { type?: string; value: number; range?: TemperatureRange } {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { value?: unknown }).value === "number"
	);
}

/**
 * The canonical Celsius reading of a compiled temperature: `celsius` and
 * `celsiusRange` when present, else recomputed from `quantity` and `unit`
 * (a JSON compiled before 1.7). `null` for a temperature in words, without
 * a recognized unit, or without a usable number. Since 1.7.0.
 */
export function temperatureCelsius(
	token: TemperatureLike,
): { celsius: number; celsiusRange?: TemperatureRange } | null {
	if (typeof token.celsius === "number") {
		return token.celsiusRange
			? { celsius: token.celsius, celsiusRange: token.celsiusRange }
			: { celsius: token.celsius };
	}
	if (!isQuantity(token.quantity)) return null;
	const celsius = toCelsius(token.quantity.value, token.unit);
	if (celsius === null) return null;
	const range =
		token.quantity.type === "range" ? token.quantity.range : undefined;
	if (range) {
		const min = toCelsius(range.min, token.unit);
		const max = toCelsius(range.max, token.unit);
		if (min !== null && max !== null)
			return { celsius, celsiusRange: { min, max } };
	}
	return { celsius };
}
