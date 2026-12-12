/**
 * Internal: how a sum's terms are stored as `parts`. Kept out of `terms.ts`,
 * which the package index re-exports wholesale.
 */
import {
	mergeTerms,
	roundQuantity,
	type Term,
	type TermValue,
} from "@gram-lang/i18n/units";
import type { QuantityPart } from "./terms";

/** A term as `parts` stores it: a single value as a plain number, like `qty`. */
export function partOfTerm(term: Term): QuantityPart {
	const v = term.value;
	const qty = typeof v === "object" && v.type === "single" ? v.value : v;
	return term.minus
		? { qty, unit: term.unit, minus: true }
		: { qty, unit: term.unit };
}

/** A value added up from several terms, rounded like a shopping entry's `qty`. */
function rounded(value: TermValue): TermValue {
	if (typeof value === "number") return roundQuantity(value);
	if (value.type === "range" && value.range) {
		return {
			...value,
			value: roundQuantity(value.value),
			range: {
				min: roundQuantity(value.range.min),
				max: roundQuantity(value.range.max),
			},
		};
	}
	return value;
}

/**
 * The `parts` of a shopping entry: its terms added up unit by unit, the way a
 * section list adds up its mentions (`1 cup + 2 tbsp` and `1 tbsp` give
 * `1 cup + 3 tbsp`). None when they come down to a single term, which `qty`
 * and `unit` already say.
 */
export function shoppingParts(
	terms: readonly Term[],
): QuantityPart[] | undefined {
	const merged = mergeTerms(terms, "unit");
	if (merged.length < 2) return undefined;
	return merged.map((term) =>
		partOfTerm({ ...term, value: rounded(term.value) }),
	);
}
