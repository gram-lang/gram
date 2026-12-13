import { describe, it, expect, spyOn } from "bun:test";
import { getDictionary, localeOf } from "../src/locales";
import { en } from "../src/locales/en";
import { fr } from "../src/locales/fr";

describe("getDictionary", () => {
	it("returns the French dictionary for 'fr'", () => {
		expect(getDictionary("fr")).toBe(fr);
	});

	it("returns the English dictionary for 'en'", () => {
		expect(getDictionary("en")).toBe(en);
	});

	it("extracts the base language from a regional code (e.g. 'fr-FR')", () => {
		expect(getDictionary("fr-FR")).toBe(fr);
	});

	it("defaults to English when no language is given", () => {
		expect(getDictionary()).toBe(en);
	});

	it("falls back to English for an unsupported language", () => {
		expect(getDictionary("de")).toBe(en);
	});

	it("is case-insensitive on the language code", () => {
		expect(getDictionary("FR")).toBe(fr);
	});

	it("reads an underscore tag (POSIX style, e.g. 'fr_FR') as its language", () => {
		expect(getDictionary("fr_FR")).toBe(fr);
		expect(getDictionary("fr_FR.UTF-8")).toBe(fr);
	});

	it("falls back to English for a tag that is not a locale", () => {
		expect(getDictionary("not a tag")).toBe(en);
	});
});

describe("localeOf", () => {
	it("keeps a valid tag, canonicalized", () => {
		expect(localeOf("fr")).toBe("fr");
		expect(localeOf("fr-fr")).toBe("fr-FR");
		expect(localeOf("en-US-u-hc-h23")).toBe("en-US-u-hc-h23");
	});

	it("reads a POSIX locale as its BCP 47 tag", () => {
		expect(localeOf("fr_FR")).toBe("fr-FR");
		expect(localeOf("en_US.UTF-8")).toBe("en-US");
		expect(localeOf("de_DE@euro")).toBe("de-DE");
	});

	it("falls back to English when there is no usable tag", () => {
		for (const lang of [undefined, "", "C", "POSIX", "not a tag", "_"]) {
			expect(localeOf(lang)).toBe("en");
		}
	});

	it("returns a tag every locale-aware function accepts", () => {
		for (const lang of ["fr_FR", "en_US.UTF-8", "C", "x"]) {
			const tag = localeOf(lang);
			expect(() => "a".toLocaleLowerCase(tag)).not.toThrow();
			expect(() => new Intl.DateTimeFormat(tag)).not.toThrow();
		}
	});

	it("forgets its oldest tags instead of growing without bound", () => {
		const canonicalize = spyOn(Intl, "getCanonicalLocales");
		try {
			localeOf("fr_BE");
			for (let i = 0; i < 64; i++) localeOf(`zz_${i}`);
			const calls = canonicalize.mock.calls.length;
			// The newest tag is still remembered, the oldest one was dropped.
			expect(localeOf("zz_63")).toBe("en");
			expect(canonicalize.mock.calls.length).toBe(calls);
			expect(localeOf("fr_BE")).toBe("fr-BE");
			expect(canonicalize.mock.calls.length).toBe(calls + 1);
		} finally {
			canonicalize.mockRestore();
		}
	});
});

describe("getDictionary with Object.prototype keys (#464)", () => {
	it.each([
		"constructor",
		"__proto__",
		"toString",
	])("returns English for %s", (lang) => {
		expect(getDictionary(lang)).toBe(getDictionary("en"));
	});
});

/** Every string of a dictionary, by its path ("renderer.serving.label"). */
function strings(value: unknown, path = ""): Map<string, string> {
	const out = new Map<string, string>();
	if (typeof value === "string") out.set(path, value);
	else if (value && typeof value === "object")
		for (const [key, child] of Object.entries(value))
			for (const [p, s] of strings(child, path ? `${path}.${key}` : key))
				out.set(p, s);
	return out;
}

/** The `{name}` placeholders `fillTemplate` fills in a string, sorted. */
const placeholders = (text: string) =>
	[...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(" ");

describe("the dictionaries", () => {
	it("give every string the same placeholders in French as in English", () => {
		const french = strings(fr);
		const mismatches = [...strings(en)].flatMap(([path, english]) => {
			const translated = french.get(path);
			if (translated === undefined) return [];
			const expected = placeholders(english);
			const actual = placeholders(translated);
			return expected === actual
				? []
				: [`${path}: en has "${expected}", fr has "${actual}"`];
		});
		expect(mismatches).toEqual([]);
	});
});
