/**
 * Orders two strings by their UTF-16 code units: the same order on every
 * machine and in every runtime, unlike a locale-aware comparison, whose result
 * follows the locale (`LC_ALL` under Node). On the strings sorted here, ISO
 * times and task ids (`s0.3.t0`), all ASCII, it is also the code point order.
 */
export function compareStrings(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}
