/**
 * Excerpt projection: rewrites an excerpt with the real output, keeping only
 * the keys it shows (plus the keys its siblings show) and its markers. The
 * result always matches: `matchExcerpt(projectExcerpt(e, a), a)` is empty.
 */
import {
	align,
	arrayContext,
	asExcerpt,
	type ExcerptObject,
	isObject,
	type JsonObject,
	type JsonValue,
	toJson,
	VOLATILE_KEYS,
} from "./match";
import { ANY, ANY_ARRAY, type Excerpt, type ExcerptNode, OMIT } from "./parse";

/** First value shown for each key across the object items of an array. */
function mergedTemplate(items: ExcerptNode[]): ExcerptObject | null {
	let merged: ExcerptObject | null = null;
	for (const item of items) {
		if (!isObject(item)) continue;
		merged ??= {};
		for (const [key, value] of Object.entries(item as ExcerptObject)) {
			if (!Object.hasOwn(merged, key)) merged[key] = value;
		}
	}
	return merged;
}

/** An item template that also shows every key its siblings show. */
function withSiblingKeys(
	item: ExcerptNode,
	merged: ExcerptObject | null,
): ExcerptNode {
	if (!isObject(item) || !merged) return item;
	return {
		...(item as ExcerptObject),
		...Object.fromEntries(
			Object.entries(merged).filter(([key]) => !Object.hasOwn(item, key)),
		),
	};
}

function project(excerpt: ExcerptNode, actual: JsonValue): ExcerptNode {
	if (excerpt === ANY) return ANY;
	if (excerpt === ANY_ARRAY && Array.isArray(actual)) return ANY_ARRAY;
	if (Array.isArray(excerpt) && Array.isArray(actual)) {
		return projectArray(excerpt, actual);
	}
	if (isObject(excerpt) && isObject(actual)) {
		return projectObject(excerpt as ExcerptObject, actual as JsonObject);
	}
	return actual as ExcerptNode;
}

function projectObject(
	excerpt: ExcerptObject,
	actual: JsonObject,
): ExcerptObject {
	const out: ExcerptObject = {};
	for (const [key, value] of Object.entries(excerpt)) {
		if (!Object.hasOwn(actual, key)) continue;
		out[key] = VOLATILE_KEYS.has(key) ? value : project(value, actual[key]!);
	}
	return out;
}

function projectArray(
	items: ExcerptNode[],
	actual: JsonValue[],
): ExcerptNode[] {
	const { elements, cost } = arrayContext(items, actual, "");
	const values = elements.map((e) => e.value);
	const merged = mergedTemplate(items);
	const template = (p: number) => withSiblingKeys(items[p]!, merged);
	const fallback = (value: JsonValue): ExcerptNode =>
		merged && isObject(value) ? project(merged, value) : (value as ExcerptNode);

	let alignment = align(items, values, cost, false);
	if (alignment.cost === Number.POSITIVE_INFINITY) {
		alignment = align(items, values, cost, true);
	}

	const hasOmit = items.includes(OMIT);
	const out: ExcerptNode[] = [];
	if (hasOmit) {
		// Keep the excerpt's shape: skipped elements become "// ...", shown
		// items are refreshed, items with no counterpart are dropped.
		for (const { p, q } of alignment.pairs) {
			if (q === null) continue;
			if (p === null) {
				if (out[out.length - 1] !== OMIT) out.push(OMIT);
			} else {
				out.push(project(template(p), values[q]!));
			}
		}
		return out;
	}

	// Complete array: every output element, in order.
	const paired = new Map<number, number>();
	for (const { p, q } of alignment.pairs) {
		if (p !== null && q !== null) paired.set(q, p);
	}
	values.forEach((value, q) => {
		const p = paired.get(q);
		out.push(p === undefined ? fallback(value) : project(template(p), value));
	});
	return out;
}

// ---------------------------------------------------------------------------
// Printing

function print(node: ExcerptNode, indent: string): string {
	if (node === ANY) return "/* ... */";
	if (node === ANY_ARRAY) return "[ ... ]";
	if (node === OMIT) return "// ...";
	const inner = `${indent}  `;
	if (Array.isArray(node)) {
		if (node.length === 0) return "[]";
		const lastValue = node.findLastIndex((item) => item !== OMIT);
		const lines = node.map((item, i) =>
			item === OMIT
				? `${inner}// ...`
				: `${inner}${print(item, inner)}${i < lastValue ? "," : ""}`,
		);
		return `[\n${lines.join("\n")}\n${indent}]`;
	}
	if (isObject(node)) {
		const entries = Object.entries(node as ExcerptObject);
		if (entries.length === 0) return "{}";
		const lines = entries.map(
			([key, value], i) =>
				`${inner}${JSON.stringify(key)}: ${print(value, inner)}${i < entries.length - 1 ? "," : ""}`,
		);
		return `{\n${lines.join("\n")}\n${indent}}`;
	}
	return JSON.stringify(node);
}

/** Prints an excerpt (2-space indent), as a fragment when it was one. */
export function printExcerpt(excerpt: Excerpt): string {
	const text = print(excerpt.root, "");
	if (!excerpt.fragment || !isObject(excerpt.root)) return text;
	return text
		.split("\n")
		.slice(1, -1)
		.map((line) => line.slice(2))
		.join("\n");
}

/** The real output, reduced to what the excerpt shows. */
export function projectExcerpt(
	excerpt: Excerpt | string,
	actual: unknown,
): string {
	const parsed = asExcerpt(excerpt);
	const json = toJson(actual);
	if (json === undefined) return printExcerpt(parsed);
	return printExcerpt({
		root: project(parsed.root, json),
		fragment: parsed.fragment,
	});
}
