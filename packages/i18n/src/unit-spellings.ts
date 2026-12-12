// Internal: not re-exported by the package index.

import { own } from "./own";

/**
 * How a reader of a language writes a canonical unit Gram brings in itself
 * (a scaled amount recomposed into a spoon the author never wrote): `càs`
 * for `tbsp` in French. A language listed here brings in no other unit (no
 * `cup` for a French reader); English, Gram's own spelling, brings in any.
 */
const UNIT_SPELLINGS: Readonly<
	Record<string, Readonly<Record<string, string>>>
> = { fr: { tsp: "càc", tbsp: "càs" } };

function baseOf(lang?: string): string | undefined {
	// `fr-CA` and a POSIX `fr_FR` both read as `fr`.
	return lang?.toLowerCase().split(/[-_]/)[0] || undefined;
}

/** The spelling of a canonical unit in a language, if it lists one. */
export function spellingIn(
	canonical: string,
	lang?: string,
): string | undefined {
	const base = baseOf(lang);
	return base ? own(own(UNIT_SPELLINGS, base), canonical) : undefined;
}

/**
 * True when a reader of `lang` writes `canonical`, so Gram may bring it in:
 * any unit in English or with no language named, otherwise only the units
 * the language spells.
 */
export function readerWrites(canonical: string, lang?: string): boolean {
	const base = baseOf(lang);
	return !base || base === "en" || spellingIn(canonical, lang) !== undefined;
}
