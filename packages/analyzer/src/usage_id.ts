// The ids that tie a mention in the steps to its entries in the section and
// the shopping list. Since 1.7.0 they are `usageId` / `usageIds`; JSON written
// before keeps only `_usageId` / `_usageIds`, read as a fallback. Internal:
// not exported from the package.

/** The `usageId` of a mention, or its deprecated `_usageId`. */
export function usageIdOf(
	usage: object | null | undefined,
): string | undefined {
	const u = usage as { usageId?: unknown; _usageId?: unknown } | null;
	const id = u?.usageId ?? u?._usageId; // @remove-in: 2.0.0 [json-internal-usage-ids]
	return typeof id === "string" ? id : undefined;
}

/** The `usageIds` of a shopping entry, or its deprecated `_usageIds`. */
export function usageIdsOfItem(
	item: object | null | undefined,
): string[] | undefined {
	const i = item as { usageIds?: unknown; _usageIds?: unknown } | null;
	const ids = i?.usageIds ?? i?._usageIds; // @remove-in: 2.0.0 [json-internal-usage-ids]
	return Array.isArray(ids) ? (ids as string[]) : undefined;
}
