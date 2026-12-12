// Internal: not re-exported by the package index.

/**
 * The value a lookup table holds under `key` itself, never one inherited from
 * `Object.prototype`: a unit, a language or a name written `constructor` or
 * `__proto__` finds nothing instead of a function (#464).
 */
export function own<T>(
	table: Readonly<Record<string, T>> | undefined,
	key: string,
): T | undefined {
	return table && Object.hasOwn(table, key) ? table[key] : undefined;
}
