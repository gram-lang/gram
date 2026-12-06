import type { IngredientData } from "./types";
import { slugify } from "@gram-lang/kitchen";
import { levenshtein } from "./levenshtein";

type Database = Record<string, IngredientData>;

/**
 * Maps `slugify(key | name | alias)` -> canonical database key, the same
 * normalization the compiler uses for ingredient ids. That is what makes a
 * recipe's `@Huile d'olive` (id `huile-d-olive`) find a hand-written database
 * entry keyed `huile-dolive`. On collision a real key beats a name, which
 * beats an alias, so an alias can never shadow another entry's own key.
 */
export function buildIngredientIndex(database: Database): Map<string, string> {
	const index = new Map<string, string>();
	const claim = (label: string, key: string) => {
		const slug = slugify(label);
		if (!index.has(slug)) index.set(slug, key);
	};
	const entries = Object.entries(database);
	for (const [key] of entries) claim(key, key);
	for (const [key, entry] of entries) {
		if (entry.name) claim(entry.name, key);
	}
	for (const [key, entry] of entries) {
		for (const alias of entry.aliases ?? []) claim(alias, key);
	}
	return index;
}

// Memoized per database object, so repeated lookups don't rebuild the index.
const indexCache = new WeakMap<object, Map<string, string>>();

function getIngredientIndex(database: Database): Map<string, string> {
	let index = indexCache.get(database);
	if (!index) {
		index = buildIngredientIndex(database);
		indexCache.set(database, index);
	}
	return index;
}

/**
 * Resolves a recipe name or compiler id to its database key. `slugify` is
 * idempotent, so `"Huile d'olive"` and `"huile-d-olive"` resolve identically.
 */
function resolveKey(nameOrId: string, database: Database): string | undefined {
	const slug = slugify(nameOrId);
	if (Object.hasOwn(database, slug)) return slug;
	return getIngredientIndex(database).get(slug);
}

export function getIngredientData(
	name: string,
	database: Database,
): IngredientData | null {
	const key = resolveKey(name, database);
	return key !== undefined ? (database[key] ?? null) : null;
}

/**
 * Resolves an ingredient name/alias to its canonical database key (e.g. "beurre" -> "butter"),
 * so that shopping-list aggregation can group aliased ingredients under one entry.
 * Falls back to `slugify(name)` when the ingredient isn't found in the database.
 */
export function resolveCanonicalId(name: string, database: Database): string {
	return resolveKey(name, database) ?? slugify(name);
}

/**
 * Whether `name` resolves to an entry of `database`: the single "unknown
 * ingredient" verdict shared by the editor, `gram check` and nutrition
 * (`analyzed.missingIngredients`). Same resolution as `getIngredientData`,
 * on the same cached index.
 */
export function isKnownIngredient(name: string, database: Database): boolean {
	return getIngredientData(name, database) !== null;
}

/**
 * Spelling suggestions for an unknown ingredient: the `name` of every entry
 * whose key, name or alias slug lies at the smallest edit distance from
 * `slugify(name)`, within `maxDistance`. An exact slug match (distance 0) is
 * not a suggestion. Each entry name appears once, in database order, so the
 * first element is the best and earliest candidate; the list is empty when
 * nothing is close enough. Meant for names `isKnownIngredient` rejected.
 */
export function findClosestIngredients(
	name: string,
	database: Database,
	maxDistance = 2,
): string[] {
	const inputSlug = slugify(name);
	let best: string[] = [];
	let bestDist = maxDistance + 1;
	for (const { slug, name: entryName } of getLabelIndex(database)) {
		// The distance is at least the length difference: a label that can
		// only tie or lose to `bestDist` from that bound alone is skipped.
		if (Math.abs(slug.length - inputSlug.length) > bestDist) continue;
		const d = levenshtein(inputSlug, slug);
		if (d === 0 || d > maxDistance || d > bestDist) continue;
		if (d < bestDist) {
			bestDist = d;
			best = [entryName];
		} else if (!best.includes(entryName)) {
			best.push(entryName);
		}
	}
	return best;
}

interface Label {
	slug: string;
	name: string;
}

// The slug of every key, name and alias, with the entry name it reports,
// in database order (key, name, then aliases per entry): what
// `findClosestIngredients` compares against. Memoized per database object,
// like the resolution index, so `slugify` runs once per label, not once
// per lookup.
const labelCache = new WeakMap<object, Label[]>();

function getLabelIndex(database: Database): Label[] {
	let labels = labelCache.get(database);
	if (!labels) {
		labels = [];
		for (const [key, entry] of Object.entries(database)) {
			for (const label of [key, entry.name, ...(entry.aliases ?? [])]) {
				labels.push({ slug: slugify(label), name: entry.name });
			}
		}
		labelCache.set(database, labels);
	}
	return labels;
}
