/**
 * The `usageId` of a mention, or its deprecated `_usageId` when it comes from
 * JSON written before 1.7.0. Internal: not exported from the package.
 */
export function usageIdOf(
	usage: object | null | undefined,
): string | undefined {
	const u = usage as { usageId?: unknown; _usageId?: unknown } | null;
	const id = u?.usageId ?? u?._usageId; // @remove-in: 2.0.0 [json-internal-usage-ids]
	return typeof id === "string" ? id : undefined;
}
