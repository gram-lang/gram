import { describe, it, expect } from "bun:test";
import {
	resolveTimeUnit,
	TIME_TO_MINUTES,
	TIME_DICTIONARIES,
} from "../src/time";

describe("resolveTimeUnit", () => {
	it("normalizes English time units", () => {
		expect(resolveTimeUnit("minutes")).toBe("m");
		expect(resolveTimeUnit("hours")).toBe("h");
		expect(resolveTimeUnit("seconds")).toBe("s");
		expect(resolveTimeUnit("day")).toBe("d");
		expect(resolveTimeUnit("days")).toBe("d");
	});

	it("normalizes French time units", () => {
		expect(resolveTimeUnit("heures", "fr")).toBe("h");
		expect(resolveTimeUnit("secondes", "fr")).toBe("s");
		expect(resolveTimeUnit("jour", "fr")).toBe("d");
		expect(resolveTimeUnit("jours", "fr")).toBe("d");
		expect(resolveTimeUnit("j", "fr")).toBe("d");
	});

	it("is case-insensitive and trims whitespace", () => {
		expect(resolveTimeUnit(" MIN ")).toBe("m");
	});

	it("returns the input unchanged when it isn't a known alias", () => {
		expect(resolveTimeUnit("fortnight")).toBe("fortnight");
	});

	it("returns an empty string for null/undefined/empty input", () => {
		expect(resolveTimeUnit(null)).toBe("");
		expect(resolveTimeUnit(undefined)).toBe("");
		expect(resolveTimeUnit("")).toBe("");
	});
});

// Audit 2026-07-22, i18n finding F-02/F-05, Phase 17: TIME_TO_MINUTES used to
// be inlined as bare multipliers inside @gram-lang/kitchen's
// quantityToMinutes, disconnected from the unit-name resolution above.
describe("TIME_TO_MINUTES", () => {
	it("has the expected conversion factor for every canonical time unit", () => {
		expect(TIME_TO_MINUTES.d).toBe(1440);
		expect(TIME_TO_MINUTES.h).toBe(60);
		expect(TIME_TO_MINUTES.m).toBe(1);
		expect(TIME_TO_MINUTES.s).toBeCloseTo(1 / 60);
	});

	it("has a factor for every canonical time unit declared in the dictionaries", () => {
		const canonicals = new Set(
			Object.values(TIME_DICTIONARIES).flatMap((dict) => Object.keys(dict)),
		);
		for (const canonical of canonicals) {
			expect(TIME_TO_MINUTES[canonical]).toBeDefined();
		}
	});
});

// TIME_GLOBAL merges every language into one table, where the last language
// silently wins: a word must never name two different units across languages.
describe("TIME_DICTIONARIES", () => {
	it("never maps one word to two different canonical time units across languages", () => {
		const seen = new Map<string, { lang: string; canonical: string }>();
		const collisions: string[] = [];
		for (const [lang, dict] of Object.entries(TIME_DICTIONARIES)) {
			for (const [canonical, aliases] of Object.entries(dict)) {
				for (const alias of [canonical, ...aliases]) {
					// Same key as compileDictionary builds.
					const key = alias.toLowerCase();
					const prev = seen.get(key);
					if (prev && prev.canonical !== canonical) {
						collisions.push(
							`"${key}": ${prev.lang} → ${prev.canonical}, ${lang} → ${canonical}`,
						);
					}
					if (!prev) seen.set(key, { lang, canonical });
				}
			}
		}
		expect(collisions).toEqual([]);
	});
});

describe("Object.prototype keys (#464)", () => {
	it.each([
		"constructor",
		"__proto__",
		"toString",
	])("reads %s as an unknown time unit", (word) => {
		expect(resolveTimeUnit(word)).toBe(word.toLowerCase());
		expect(resolveTimeUnit(word, "fr")).toBe(word.toLowerCase());
	});
});
