/**
 * Excerpt matcher: compares an excerpt with the real output.
 *
 * - Objects: every key shown must exist with the same value; omitted keys are
 *   fine and key order does not matter.
 * - Arrays: complete and in order, unless `// ...` marks omitted elements.
 * - Siblings: a key shown on one element of an array of objects must be shown
 *   on every element that has it in the output.
 * - Numbers are compared exactly.
 * - Volatile values (closed list below) are never compared.
 */
import {
	ANY,
	ANY_ARRAY,
	type Excerpt,
	type ExcerptNode,
	OMIT,
	parseExcerpt,
} from "./parse";

/** Keys whose value depends on the build, not on the recipe. */
export const VOLATILE_KEYS: ReadonlySet<string> = new Set(["generator"]);
/** Diagnostic codes that depend on the current time. */
export const VOLATILE_CODES: ReadonlySet<string> = new Set(["START_IN_PAST"]);

export type MismatchKind =
	| "missing-key"
	| "value"
	| "array-length"
	| "array-order"
	| "sibling-key";

export interface Mismatch {
	path: string;
	kind: MismatchKind;
	expected?: unknown;
	actual?: unknown;
	message: string;
}

export type JsonValue =
	| null
	| boolean
	| number
	| string
	| JsonValue[]
	| { [key: string]: JsonValue };

export type JsonObject = { [key: string]: JsonValue };
export type ExcerptObject = { [key: string]: ExcerptNode };

export const isObject = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === "object" && !Array.isArray(value);

/** The output as it would be serialized (drops `undefined`, `toJSON`, ...). */
export function toJson(value: unknown): JsonValue | undefined {
	const text = JSON.stringify(value);
	return text === undefined ? undefined : (JSON.parse(text) as JsonValue);
}

export const asExcerpt = (excerpt: Excerpt | string): Excerpt =>
	typeof excerpt === "string" ? parseExcerpt(excerpt) : excerpt;

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
export const keyPath = (path: string, key: string): string =>
	IDENTIFIER.test(key)
		? path
			? `${path}.${key}`
			: key
		: `${path}[${JSON.stringify(key)}]`;
export const indexPath = (path: string, index: number): string =>
	`${path}[${index}]`;

/** An actual array element, with its index in the unfiltered output. */
export interface Indexed {
	value: JsonValue;
	index: number;
}

/** Output elements, minus diagnostics that depend on the current time. */
export function stableElements(actual: JsonValue[]): Indexed[] {
	return actual
		.map((value, index) => ({ value, index }))
		.filter(
			({ value }) =>
				!(
					isObject(value) &&
					typeof value.code === "string" &&
					VOLATILE_CODES.has(value.code)
				),
		);
}

/** Keys shown on at least one object element of an excerpt array. */
export function siblingKeysOf(items: ExcerptNode[]): string[] {
	const keys = new Set<string>();
	for (const item of items) {
		if (isObject(item)) for (const key of Object.keys(item)) keys.add(key);
	}
	return [...keys];
}

// ---------------------------------------------------------------------------
// Messages

function show(value: unknown): string {
	if (value === ANY) return "/* ... */";
	if (value === ANY_ARRAY) return "[ ... ]";
	if (value === undefined) return "nothing";
	const text = JSON.stringify(value, (_key, v) =>
		v === ANY
			? "/* ... */"
			: v === ANY_ARRAY
				? "[ ... ]"
				: v === OMIT
					? "// ..."
					: v,
	);
	return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

function mismatch(
	kind: MismatchKind,
	path: string,
	expected: unknown,
	actual: unknown,
): Mismatch {
	const where = path || "(root)";
	let message: string;
	switch (kind) {
		case "missing-key":
			message = `${where}: shown in the excerpt (${show(expected)}), absent from the output`;
			break;
		case "value":
			message =
				actual === undefined
					? `${where}: shown element ${show(expected)} matches no element of the output`
					: `${where}: excerpt ${show(expected)}, output ${show(actual)}`;
			break;
		case "array-length":
			message = `${where}: excerpt shows ${expected} element(s), output has ${actual}; show them all or mark the omitted ones with "// ..."`;
			break;
		case "array-order":
			message = `${where}: the elements shown exist in the output, but not in this order or position`;
			break;
		case "sibling-key":
			message = `${where}: shown on sibling elements, missing here (output: ${show(actual)})`;
			break;
	}
	return { path, kind, expected, actual, message };
}

// ---------------------------------------------------------------------------
// Comparison

function compare(
	excerpt: ExcerptNode,
	actual: JsonValue,
	path: string,
	siblingKeys: readonly string[],
	out: Mismatch[],
): void {
	if (excerpt === ANY) return;
	if (excerpt === ANY_ARRAY) {
		if (!Array.isArray(actual))
			out.push(mismatch("value", path, excerpt, actual));
		return;
	}
	if (Array.isArray(excerpt)) {
		if (!Array.isArray(actual)) {
			out.push(mismatch("value", path, excerpt, actual));
			return;
		}
		compareArray(excerpt, actual, path, out);
		return;
	}
	if (isObject(excerpt)) {
		if (!isObject(actual)) {
			out.push(mismatch("value", path, excerpt, actual));
			return;
		}
		compareObject(
			excerpt as ExcerptObject,
			actual as JsonObject,
			path,
			siblingKeys,
			out,
		);
		return;
	}
	if (excerpt !== actual) out.push(mismatch("value", path, excerpt, actual));
}

function compareObject(
	excerpt: ExcerptObject,
	actual: JsonObject,
	path: string,
	siblingKeys: readonly string[],
	out: Mismatch[],
): void {
	for (const [key, value] of Object.entries(excerpt)) {
		const childPath = keyPath(path, key);
		if (!Object.hasOwn(actual, key)) {
			out.push(mismatch("missing-key", childPath, value, undefined));
		} else if (!VOLATILE_KEYS.has(key)) {
			compare(value, actual[key]!, childPath, [], out);
		}
	}
	for (const key of siblingKeys) {
		if (Object.hasOwn(excerpt, key) || VOLATILE_KEYS.has(key)) continue;
		if (Object.hasOwn(actual, key)) {
			out.push(
				mismatch("sibling-key", keyPath(path, key), undefined, actual[key]),
			);
		}
	}
}

/** One step of an alignment: excerpt item `p` paired with output element `q`. */
export interface Pair {
	p: number | null;
	q: number | null;
}

export interface Alignment {
	pairs: Pair[];
	cost: number;
}

const INF = Number.POSITIVE_INFINITY;

function leafCount(node: ExcerptNode): number {
	if (Array.isArray(node))
		return node.reduce((n: number, c) => n + leafCount(c), 0) || 1;
	if (isObject(node)) {
		return (
			Object.values(node as ExcerptObject).reduce(
				(n: number, c) => n + leafCount(c),
				0,
			) || 1
		);
	}
	return 1;
}

/**
 * Pairs excerpt items with output elements, minimizing mismatches.
 *
 * Strict: every shown item takes exactly one element, in order; elements are
 * skipped only under a `// ...` marker (Infinity when impossible).
 * Loose: elements may also be skipped anywhere, and shown items dropped (at the
 * cost of their leaves), so a best pairing always exists for reporting.
 */
export function align(
	items: ExcerptNode[],
	elements: JsonValue[],
	cost: (p: number, q: number) => number,
	loose: boolean,
): Alignment {
	const m = items.length;
	const n = elements.length;
	// best[p][q]: least cost of aligning items[p..] with elements[q..]
	const best: number[][] = Array.from({ length: m + 1 }, () =>
		new Array<number>(n + 1).fill(INF),
	);
	const choice: Array<
		Array<"pair" | "skipElement" | "skipItem" | "endOmit" | null>
	> = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(null));
	for (let p = m; p >= 0; p--) {
		for (let q = n; q >= 0; q--) {
			if (p === m) {
				best[p]![q] = q === n || loose ? 0 : INF;
				choice[p]![q] = q === n ? null : "skipElement";
				continue;
			}
			const item = items[p]!;
			const options: Array<
				[number, "pair" | "skipElement" | "skipItem" | "endOmit"]
			> = [];
			if (item === OMIT) {
				options.push([best[p + 1]![q]!, "endOmit"]);
				if (q < n) options.push([best[p]![q + 1]!, "skipElement"]);
			} else {
				if (q < n) options.push([cost(p, q) + best[p + 1]![q + 1]!, "pair"]);
				if (loose) {
					options.push([leafCount(item) + best[p + 1]![q]!, "skipItem"]);
					if (q < n) options.push([best[p]![q + 1]!, "skipElement"]);
				}
			}
			for (const [value, step] of options) {
				if (value < best[p]![q]!) {
					best[p]![q] = value;
					choice[p]![q] = step;
				}
			}
		}
	}
	const pairs: Pair[] = [];
	const total = best[0]![0]!;
	if (total === INF) return { pairs, cost: INF };
	let p = 0;
	let q = 0;
	while (p < m || q < n) {
		const step = choice[p]![q];
		if (step === "pair") pairs.push({ p: p++, q: q++ });
		else if (step === "skipElement") pairs.push({ p: null, q: q++ });
		else if (step === "skipItem") pairs.push({ p: p++, q: null });
		else if (step === "endOmit") p++;
		else break;
	}
	return { pairs, cost: total };
}

/** Context for comparing the elements of one array. */
export function arrayContext(
	items: ExcerptNode[],
	actual: JsonValue[],
	path: string,
) {
	const elements = stableElements(actual);
	const siblingKeys = siblingKeysOf(items);
	const memo = new Map<string, Mismatch[]>();
	const diff = (p: number, q: number): Mismatch[] => {
		const key = `${p}:${q}`;
		let found = memo.get(key);
		if (!found) {
			found = [];
			const element = elements[q]!;
			compare(
				items[p]!,
				element.value,
				indexPath(path, element.index),
				siblingKeys,
				found,
			);
			memo.set(key, found);
		}
		return found;
	};
	// A shown object or array gets a "value" mismatch only against a value of
	// another type: it is then wrong in every leaf it shows. Weighing it 1
	// would let it pair with any string.
	const weight = (m: Mismatch) =>
		m.kind === "value" && (Array.isArray(m.expected) || isObject(m.expected))
			? leafCount(m.expected as ExcerptNode)
			: 1;
	const cost = (p: number, q: number) =>
		diff(p, q).reduce((total, m) => total + weight(m), 0);
	return { elements, siblingKeys, diff, cost };
}

/** Every shown item matches a distinct element exactly, just not in place. */
function onlyOrderDiffers(
	items: ExcerptNode[],
	count: number,
	cost: (p: number, q: number) => number,
): boolean {
	const used = new Set<number>();
	for (let p = 0; p < items.length; p++) {
		if (items[p] === OMIT) continue;
		let found = -1;
		for (let q = 0; q < count; q++) {
			if (!used.has(q) && cost(p, q) === 0) {
				found = q;
				break;
			}
		}
		if (found < 0) return false;
		used.add(found);
	}
	return true;
}

function compareArray(
	items: ExcerptNode[],
	actual: JsonValue[],
	path: string,
	out: Mismatch[],
): void {
	const { elements, diff, cost } = arrayContext(items, actual, path);
	const values = elements.map((e) => e.value);
	const strict = align(items, values, cost, false);
	if (strict.cost === 0) return;

	if (strict.cost === INF) {
		const shown = items.filter((item) => item !== OMIT).length;
		out.push(mismatch("array-length", path, shown, elements.length));
	} else if (onlyOrderDiffers(items, elements.length, cost)) {
		out.push(mismatch("array-order", path, undefined, undefined));
		return;
	}

	const alignment =
		strict.cost === INF ? align(items, values, cost, true) : strict;
	for (const { p, q } of alignment.pairs) {
		if (p === null) continue;
		if (q === null) {
			out.push(mismatch("value", path, items[p], undefined));
		} else {
			out.push(...diff(p, q));
		}
	}
}

/** Lists every difference between an excerpt and the real output. */
export function matchExcerpt(
	excerpt: Excerpt | string,
	actual: unknown,
): Mismatch[] {
	const { root } = asExcerpt(excerpt);
	const json = toJson(actual);
	const out: Mismatch[] = [];
	if (json === undefined) {
		out.push(mismatch("value", "", root, undefined));
		return out;
	}
	compare(root, json, "", [], out);
	return out;
}
