// A plain guard for `analyze()`'s options, free of any schema library: the
// playground imports `analyze` and must not carry zod for it. It refuses what
// `AnalyzerOptionsSchema` (`./schemas`) refuses and keeps only the keys it
// knows, the way zod strips unknown keys; `options.test.ts` checks the two
// agree.
import type { AnalyzerOptions } from "./types";

const BOOLEAN_KEYS = [
	"enableMassStandardization",
	"enableYieldCalculation",
	"enableNutritionalEstimation",
	"enableBakersMath",
] as const;

const STRING_KEYS = ["bakersReference", "lang"] as const;

/**
 * The options `analyze()` reads, checked: an absent or falsy `options` is
 * `{}`, unknown keys are dropped, and a key of the wrong type (or a
 * `portions` that is not a positive, finite number) throws a `TypeError`
 * naming every key at fault.
 */
export function checkAnalyzerOptions(options: unknown): AnalyzerOptions {
	const input = options || {};
	if (typeof input !== "object" || Array.isArray(input)) {
		throw new TypeError(
			"Invalid analyzer options: expected an object of options.",
		);
	}
	const source = input as Record<string, unknown>;
	const out: Record<string, unknown> = {};
	const issues: string[] = [];

	for (const key of BOOLEAN_KEYS) {
		const value = source[key];
		if (value === undefined) continue;
		if (typeof value === "boolean") out[key] = value;
		else issues.push(`${key}: expected a boolean`);
	}
	for (const key of STRING_KEYS) {
		const value = source[key];
		if (value === undefined) continue;
		if (typeof value === "string") out[key] = value;
		else issues.push(`${key}: expected a string`);
	}
	const portions = source.portions;
	if (portions !== undefined) {
		if (
			typeof portions === "number" &&
			Number.isFinite(portions) &&
			portions > 0
		)
			out.portions = portions;
		else issues.push("portions: expected a positive number");
	}

	if (issues.length > 0) {
		throw new TypeError(`Invalid analyzer options: ${issues.join("; ")}.`);
	}
	return out as AnalyzerOptions;
}
