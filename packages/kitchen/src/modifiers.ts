/**
 * The modifiers of an entry that merges one more mention of an ingredient
 * (a section list, the shopping list): every modifier a mention carries,
 * except `optional`, kept only when every mention is optional. One required
 * mention makes the ingredient needed (#401, #439).
 *
 * `merged` is the entry's modifiers so far, `undefined` before its first
 * mention; `first` says the mention is that first one.
 */
export function mergeModifiers(
	merged: readonly string[] | undefined,
	mention: readonly string[] | undefined,
	first: boolean,
): string[] | undefined {
	if (first) return mention?.length ? [...mention] : undefined;
	const optional =
		!!merged?.includes("optional") && !!mention?.includes("optional");
	const result = [...new Set([...(merged ?? []), ...(mention ?? [])])].filter(
		(m) => m !== "optional" || optional,
	);
	return result.length > 0 ? result : undefined;
}
