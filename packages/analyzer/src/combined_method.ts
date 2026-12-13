import type { ConversionMethod } from "@gram-lang/kitchen";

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
