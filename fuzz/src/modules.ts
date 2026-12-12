/**
 * A light two-file project around a fuzzed source: the source is a base
 * module, and a small importer brings it in with `@use`. Which importer is a
 * pure function of the source, so an input always replays the same project.
 */

/** Where the fuzzed source lives in the in-memory project. */
export const BASE_URI = "/bases/base.gram";

/** The importer, the entry of the composition. */
export const ENTRY_URI = "/main.gram";

export interface TwoFileProject {
	/** Which importer was picked, for a readable violation message. */
	shape: string;
	files: Record<string, string>;
	/** URIs the reader already has on hand (`--stock`). */
	stock: Set<string>;
}

const HEADER = "---\ntitle: Fuzz importer\n---\n\n";

/**
 * FNV-1a over the UTF-16 code units, then murmur3's final mix: FNV alone
 * leaves its low bits weak (sources that differ by a trailing character would
 * all pick the same shape), and both the shape and the sample read low bits.
 */
function hash(text: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	h ^= h >>> 16;
	h = Math.imul(h, 0x85ebca6b);
	h ^= h >>> 13;
	h = Math.imul(h, 0xc2b2ae35);
	h ^= h >>> 16;
	return h >>> 0;
}

/**
 * One input in `COMPOSE_SAMPLE` is composed: the composition re-parses the
 * source (a host only serves text) and costs about as much as everything
 * else per input together, so composing every input would slow a run by a
 * third. The pick is a pure function of the source, so a replay composes
 * exactly when the run did; it is drawn from other bits of the hash than the
 * importer shape, so every shape is sampled.
 */
export const COMPOSE_SAMPLE = 3;

export function isComposeSampled(source: string): boolean {
	return Math.floor(hash(source) / 4) % COMPOSE_SAMPLE === 0;
}

/** The first reference name the base writes (`&dough`), a candidate named export. */
function firstReference(base: string): string | undefined {
	return /&([\p{L}_][\p{L}\p{N}_-]*)/u.exec(base)?.[1];
}

function importer(use: string, body: string): string {
	return `${HEADER}${use}\n\n## Assemble\n\n${body}\n`;
}

/**
 * The project for `base`: one of a default import used with a quantity, a
 * bare use with `@use`-level retro-planning, a stocked import, or a
 * destructured import of the first reference the base writes.
 */
export function twoFileProject(base: string): TwoFileProject {
	const files = (main: string) => ({ [ENTRY_URI]: main, [BASE_URI]: base });
	const ref = firstReference(base);
	const pick = hash(base) % 4;
	// No reference to destructure: a default import instead.
	switch (pick === 3 && !ref ? 0 : pick) {
		case 1:
			return {
				shape: "retro-planned bare use",
				files: files(
					importer(
						`@use "./bases/base.gram" as &base ~{-1d}`,
						"Spread &base over the tray.",
					),
				),
				stock: new Set(),
			};
		case 2:
			return {
				shape: "stocked import",
				files: files(
					importer(
						`@use "@/bases/base.gram" as &base`,
						"Fold &base{150g} into @flour{100g}.",
					),
				),
				stock: new Set([BASE_URI]),
			};
		case 3:
			return {
				shape: "destructured import",
				files: files(
					importer(
						`@use "./bases/base.gram" as { &${ref} }`,
						`Whisk &${ref}{100g} with @sugar{50g}.`,
					),
				),
				stock: new Set(),
			};
		default:
			return {
				shape: "default import",
				files: files(
					importer(
						`@use "./bases/base.gram" as &base`,
						"Fold &base{200g} into @flour{100g}.",
					),
				),
				stock: new Set(),
			};
	}
}
