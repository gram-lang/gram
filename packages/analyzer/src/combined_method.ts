import type { ConversionMethod } from "@gram-lang/kitchen";
import type { TermMass, WeighedAmount } from "./mass_standardization";

/**
 * The method a shopping entry reports for the mentions it adds up. When they
 * were all weighed the same way, the entry keeps that method, the one the
 * section gives each mention (`density`, `unit_weight`...); only mentions
 * weighed in different ways fall back to a summary: `relative` if one of them
 * comes from a formula (it can't anchor Baker's Math), else `estimate` or
 * `physical`.
 */
export function combinedMethod(
	methods: readonly (ConversionMethod | undefined)[],
	hasEstimate: boolean,
): ConversionMethod {
	if (methods.includes("relative")) return "relative";
	const [first] = methods;
	if (first && methods.every((m) => m === first)) return first;
	return hasEstimate ? "estimate" : "physical";
}

/**
 * The method an amount weighed term by term reports (`weighAmount`): the
 * terms' own when they share one, else `estimate` if any term is one, else
 * `explicit` if any term is, else `physical`. Format 2 reads the terms again
 * to tell those last two from a single method (RFC 7.6.4, "mixed").
 */
export function methodOfTerms(
	known: readonly TermMass[],
): WeighedAmount["method"] {
	const methods = new Set(known.map((k) => k.method));
	if (methods.size === 1) return known[0]!.method;
	if (known.some((k) => k.isEstimate)) return "estimate";
	return methods.has("explicit") ? "explicit" : "physical";
}
